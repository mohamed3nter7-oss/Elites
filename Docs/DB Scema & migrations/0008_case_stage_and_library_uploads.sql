-- 0008: Case lifecycle and admin uploads to the legal library.
--
-- 1. Cases get a lifecycle stage separate from archiving:
--      active -> deferred (postponed to a hearing date) -> finished.
--    `status` (active/archived) keeps meaning "shown or hidden"; `stage` is where the case is.
--    The browser may set stage and next_hearing_date on its own cases (column grants + RLS).
-- 2. Admins upload law books to the private `legal-corpus` bucket from the web app. The API
--    registers the file in legal_source_files and calls n8n WF-00 (webhook), which records its
--    progress in the new ingestion_* columns.

-- ---- 1. Case stage ------------------------------------------------------------------------

create type public.case_stage as enum ('active', 'deferred', 'finished');

alter table public.cases
  add column stage public.case_stage not null default 'active',
  add column next_hearing_date date,
  add column stage_changed_at timestamptz not null default now();

create or replace function public.cases_stage_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
  end if;
  return new;
end;
$$;

create trigger cases_stage_touch
  before update of stage on public.cases
  for each row execute function public.cases_stage_touch();

grant insert (stage, next_hearing_date), update (stage, next_hearing_date) on public.cases to authenticated;

create index cases_owner_stage_idx on public.cases (owner_id, stage);
create index cases_owner_hearing_idx on public.cases (owner_id, next_hearing_date)
  where next_hearing_date is not null;

-- ---- 2. Legal library uploads -------------------------------------------------------------

alter table public.legal_source_files
  add column uploaded_by uuid references auth.users (id) on delete set null,
  add column library_request_id uuid references public.library_requests (id) on delete set null,
  add column ingestion_message text,
  add column ingestion_execution_id text,
  add column ingestion_started_at timestamptz,
  add column ingested_at timestamptz,
  add column article_count integer;

create index legal_source_files_request_idx on public.legal_source_files (library_request_id)
  where library_request_id is not null;

alter table public.legal_source_files drop constraint legal_source_files_ingestion_status_check;
alter table public.legal_source_files add constraint legal_source_files_ingestion_status_check
  check (ingestion_status in ('not_started', 'queued', 'processing', 'indexed', 'failed'));

-- Law books are PDFs; same 50 MB ceiling as case files (n8n reads the whole file in memory).
update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array['application/pdf']
 where id = 'legal-corpus';

-- Only admins may put files in the bucket. Nobody reads it from the browser: the API hands
-- out short signed links.
create policy legal_corpus_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'legal-corpus'
    and exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()))
  );
