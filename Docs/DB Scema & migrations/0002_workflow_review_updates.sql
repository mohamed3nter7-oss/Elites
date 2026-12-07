-- =====================================================================
-- Mashoora.ai  |  Migration 0002: Pre-build workflow review updates
-- Date   : 3 December 2026
-- Prereq : Run AFTER Mashoora_schema_v1.2.sql (0001) on Supabase.
-- Purpose:
--   1. Add n8n_execution_id and heartbeat_at to case_documents so WF-06
--      (Error handling) can locate failed document jobs by execution ID
--      and WF-07 (Watchdog) can detect stuck document ingestion.
--   2. Update start_document to record n8n_execution_id and heartbeat_at,
--      and add touch_document_heartbeat for WF-01 single-batch-per-execution
--      chaining (Batch 2, Batch 3, ...).
--   3. Add find_execution_target(p_execution_id) so WF-06 can resolve any
--      n8n execution ID to its active run or document in one RPC call,
--      while ignoring already-finished (succeeded/canceled) runs.
--   4. Update fail_stale_runs to also catch runs stuck in 'queued'
--      (default > 10 min) in addition to 'running' (default > 30 min).
--   5. Add fail_stale_documents to catch documents stuck in 'processing'
--      (default > 15 min) or 'pending' (default > 10 min).
--   6. Enforce service_role-only EXECUTE grants on all added/replaced
--      functions (matching Schema v1.2 section 16).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Columns and indexes for execution tracking and heartbeats
-- ---------------------------------------------------------------------
alter table public.case_documents
  add column if not exists n8n_execution_id text,
  add column if not exists heartbeat_at     timestamptz;

create index if not exists runs_execution_id_idx
  on public.runs (n8n_execution_id)
  where n8n_execution_id is not null;

create index if not exists case_documents_execution_id_idx
  on public.case_documents (n8n_execution_id)
  where n8n_execution_id is not null;

create index if not exists case_documents_active_idx
  on public.case_documents (status)
  where status in ('pending', 'processing') and deleted_at is null;

-- ---------------------------------------------------------------------
-- 2. Document lifecycle updates (WF-01 single-batch-per-execution)
-- ---------------------------------------------------------------------

-- Drop old 2-argument signature to avoid overload ambiguity.
drop function if exists public.start_document(uuid, int);

-- Starts a 'pending' or 'failed' document (Batch 1 or retry).
-- Stores the parent WF-01 execution ID and initializes heartbeat_at.
create or replace function public.start_document(
  p_document_id  uuid,
  p_page_count   int  default null,
  p_execution_id text default null)
returns public.case_documents
language plpgsql
set search_path = public
as $$
declare
  d public.case_documents%rowtype;
begin
  select * into d
    from public.case_documents
   where id = p_document_id and deleted_at is null
     for update;
  if not found then
    raise exception 'start_document: document % not found', p_document_id;
  end if;
  if d.status not in ('pending', 'failed') then
    raise exception 'start_document: document % is %, only pending or failed documents can be started',
      p_document_id, d.status;
  end if;

  update public.case_documents
     set status           = 'processing',
         attempt          = attempt + 1,
         status_message   = null,
         error_kind       = null,
         processed_at     = null,
         page_count       = coalesce(p_page_count, page_count),
         n8n_execution_id = coalesce(p_execution_id, n8n_execution_id),
         heartbeat_at     = now()
   where id = p_document_id
   returning * into d;
  return d;
end;
$$;

-- Called at the start of chained WF-01 executions (Batch 2, Batch 3, ...)
-- while the document is already 'processing'. Refreshes heartbeat_at and
-- records the current batch's n8n_execution_id for WF-06 error lookup.
create or replace function public.touch_document_heartbeat(
  p_document_id  uuid,
  p_execution_id text default null,
  p_page_count   int  default null)
returns public.case_documents
language plpgsql
set search_path = public
as $$
declare
  d public.case_documents%rowtype;
begin
  update public.case_documents
     set heartbeat_at     = now(),
         n8n_execution_id = coalesce(p_execution_id, n8n_execution_id),
         page_count       = coalesce(p_page_count, page_count)
   where id = p_document_id
     and deleted_at is null
     and status = 'processing'
   returning * into d;
  if not found then
    raise exception 'touch_document_heartbeat: document % not found or not processing', p_document_id;
  end if;
  return d;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Execution lookup helper for WF-06 (Error handling)
-- ---------------------------------------------------------------------

-- Given an n8n execution ID from the Error Trigger, returns the matching
-- active run ('queued'/'running') or active document ('pending'/'processing').
-- Already-finished runs ('succeeded'/'canceled') and finished documents
-- ('ready'/'needs_review') are intentionally ignored.
create or replace function public.find_execution_target(p_execution_id text)
returns table (
  target_type    text,
  target_id      uuid,
  current_status text,
  task_type      text
)
language sql
stable
set search_path = public
as $$
  select 'run'::text, r.id, r.status::text, r.task_type::text
    from public.runs r
   where r.n8n_execution_id = p_execution_id
     and r.status in ('queued', 'running')
  union all
  select 'document'::text, d.id, d.status::text, 'ingest'::text
    from public.case_documents d
   where d.n8n_execution_id = p_execution_id
     and d.deleted_at is null
     and d.status in ('pending', 'processing')
  limit 1;
$$;

-- ---------------------------------------------------------------------
-- 4. Watchdog functions for WF-07 (Schedule every 5 minutes)
-- ---------------------------------------------------------------------

-- Drop old 1-argument signature to avoid overload ambiguity.
drop function if exists public.fail_stale_runs(int);

-- Marks runs that stopped reporting progress ('running' > p_running_minutes)
-- OR never started ('queued' > p_queued_minutes) as failed (temporary).
create or replace function public.fail_stale_runs(
  p_running_minutes int default 30,
  p_queued_minutes  int default 10)
returns setof uuid
language sql
set search_path = public
as $$
  update public.runs
     set status        = 'failed',
         finished_at   = now(),
         error_kind    = 'temporary',
         error_code    = case when status = 'queued' then 'stale_queued_run' else 'stale_run' end,
         error_message = case
                           when status = 'queued'
                             then 'The run did not start in time and was marked failed. Retry to run again.'
                           else 'The run stopped reporting progress and was marked failed.'
                         end
   where (status = 'running'
          and coalesce(heartbeat_at, started_at) < now() - make_interval(mins => greatest(p_running_minutes, 1)))
      or (status = 'queued'
          and created_at < now() - make_interval(mins => greatest(p_queued_minutes, 1)))
  returning id;
$$;

-- Marks documents stuck in 'processing' (> p_processing_minutes without a
-- heartbeat) or 'pending' (> p_pending_minutes without starting) as failed
-- (temporary) so the UI shows Failed + Retry instead of an endless spinner.
create or replace function public.fail_stale_documents(
  p_processing_minutes int default 15,
  p_pending_minutes    int default 10)
returns setof uuid
language sql
set search_path = public
as $$
  update public.case_documents
     set status         = 'failed',
         error_kind     = 'temporary',
         status_message = case
                            when status = 'pending'
                              then 'Document processing did not start in time. Retry to start.'
                            else 'Document processing stopped reporting progress. Retry to continue from the last saved batch.'
                          end,
         processed_at   = null
   where deleted_at is null
     and (
       (status = 'processing'
        and coalesce(heartbeat_at, uploaded_at) < now() - make_interval(mins => greatest(p_processing_minutes, 1)))
       or
       (status = 'pending'
        and uploaded_at < now() - make_interval(mins => greatest(p_pending_minutes, 1)))
     )
  returning id;
$$;

-- ---------------------------------------------------------------------
-- 5. Privileges (service_role only — per Schema v1.2 section 16)
-- ---------------------------------------------------------------------
revoke execute on function public.start_document(uuid, int, text)              from public, anon, authenticated;
revoke execute on function public.touch_document_heartbeat(uuid, text, int)    from public, anon, authenticated;
revoke execute on function public.find_execution_target(text)                  from public, anon, authenticated;
revoke execute on function public.fail_stale_runs(int, int)                    from public, anon, authenticated;
revoke execute on function public.fail_stale_documents(int, int)               from public, anon, authenticated;

grant execute on function public.start_document(uuid, int, text)               to service_role;
grant execute on function public.touch_document_heartbeat(uuid, text, int)     to service_role;
grant execute on function public.find_execution_target(text)                   to service_role;
grant execute on function public.fail_stale_runs(int, int)                     to service_role;
grant execute on function public.fail_stale_documents(int, int)                to service_role;