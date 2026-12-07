-- =====================================================================
-- Mashoora.ai  |  Migration 0005: Document Chunks Ingest (Vector Store staging)
-- Date   : 5 December 2026
-- Prereq : Run AFTER Mashoora_schema_v1.2.sql (0001), 0002, 0003 and
--          0004_legal_sources_ingest.sql (0004).
-- Purpose:
--   Same pattern as 0004, for case files. public.document_chunks needs
--   document_id, case_id, owner_id, page_number, ordinal (NOT NULL, FKs)
--   and an idempotent upsert on (document_id, page_number, ordinal), which
--   the n8n Supabase Vector Store node cannot do on its own.
--
--   The node inserts into this staging table; an AFTER INSERT trigger
--   moves each row into public.document_chunks and deletes it from the
--   staging table.
--
--   Used by: WF-01 Document Ingestion -> Supabase Vector Store
--            (Table Name = document_chunks_ingest)
--   Required metadata keys (Default Data Loader -> Options -> Metadata):
--     document_id, case_id, owner_id, page_number, ordinal, token_count
--   Note: document_pages rows must exist first (FK on document_id,
--   page_number). WF-01 upserts pages before chunking, so this holds.
-- =====================================================================

-- 1. Staging table (shape required by the n8n Supabase Vector Store node)
create table if not exists public.document_chunks_ingest (
  id         uuid primary key default gen_random_uuid(),
  content    text  not null,
  metadata   jsonb not null default '{}'::jsonb,
  embedding  extensions.vector(1536),
  created_at timestamptz not null default now()
);

comment on table public.document_chunks_ingest is
  'Staging table for the n8n Supabase Vector Store node (WF-01). Rows are moved to document_chunks by trigger and deleted immediately.';

-- 2. Lock it down: service_role only (case content is private)
alter table public.document_chunks_ingest enable row level security;
revoke all on public.document_chunks_ingest from public, anon, authenticated;
grant select, insert, update, delete on public.document_chunks_ingest to service_role;

-- 3. Move staged row -> document_chunks (upsert on document_id + page_number + ordinal)
create or replace function public.document_chunks_ingest_upsert()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  m jsonb := coalesce(new.metadata, '{}'::jsonb);
begin
  if public.try_uuid(m ->> 'document_id') is null
     or public.try_uuid(m ->> 'case_id') is null
     or public.try_uuid(m ->> 'owner_id') is null then
    raise exception 'document_chunks_ingest: metadata.document_id, case_id and owner_id (valid UUIDs) are required';
  end if;
  if coalesce(m ->> 'page_number', '') = '' or coalesce(m ->> 'ordinal', '') = '' then
    raise exception 'document_chunks_ingest: metadata.page_number and metadata.ordinal are required';
  end if;

  insert into public.document_chunks
    (document_id, case_id, owner_id, page_number, ordinal, content, embedding, token_count)
  values (
    (m ->> 'document_id')::uuid,
    (m ->> 'case_id')::uuid,
    (m ->> 'owner_id')::uuid,
    (m ->> 'page_number')::int,
    (m ->> 'ordinal')::int,
    new.content,
    new.embedding,
    nullif(m ->> 'token_count', '')::int)
  on conflict (document_id, page_number, ordinal) do update
    set content     = excluded.content,
        embedding   = excluded.embedding,
        token_count = excluded.token_count;

  delete from public.document_chunks_ingest where id = new.id;
  return null;
end;
$$;

revoke execute on function public.document_chunks_ingest_upsert() from public, anon, authenticated;

-- 4. Trigger
drop trigger if exists document_chunks_ingest_upsert on public.document_chunks_ingest;
create trigger document_chunks_ingest_upsert
after insert on public.document_chunks_ingest
for each row execute function public.document_chunks_ingest_upsert();

-- 5. Verify (optional, run manually):
--   select tgname from pg_trigger where tgname = 'document_chunks_ingest_upsert';
--   select count(*) from public.document_chunks_ingest;   -- should be 0 after a WF-01 run
