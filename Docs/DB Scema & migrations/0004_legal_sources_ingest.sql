-- =====================================================================
-- Mashoora.ai  |  Migration 0004: Legal Sources Ingest (Vector Store staging)
-- Date   : 5 December 2026
-- Prereq : Run AFTER Mashoora_schema_v1.2.sql (0001),
--          0002_workflow_review_updates.sql (0002) and
--          0003_n8n_vector_store_adapters.sql (0003).
-- Purpose:
--   n8n's built-in "Supabase Vector Store" node (Insert Documents mode)
--   writes only (content, metadata, embedding) and cannot upsert on a
--   composite key. public.legal_sources needs file_id, chunk_key, title, ...
--   (NOT NULL) and an idempotent upsert on (file_id, chunk_key).
--
--   This migration adds a staging table with the exact shape the node
--   expects. An AFTER INSERT trigger moves every staged row into
--   public.legal_sources (INSERT ... ON CONFLICT DO UPDATE) and then
--   deletes it from the staging table.
--
--   Used by: WF-00 Corpus Ingestion -> Supabase Vector Store
--            (Table Name = legal_sources_ingest)
--   Required metadata keys (Default Data Loader -> Options -> Metadata):
--     file_id, chunk_key, source_type, title,
--     article_number, ruling_number, heading, source_page
--   jurisdiction / status are inherited from legal_source_files by the
--   existing legal_sources_before_insert trigger (Schema v1.2).
-- =====================================================================

-- 1. Staging table (shape required by the n8n Supabase Vector Store node)
create table if not exists public.legal_sources_ingest (
  id         uuid primary key default gen_random_uuid(),
  content    text  not null,
  metadata   jsonb not null default '{}'::jsonb,
  embedding  extensions.vector(1536),
  created_at timestamptz not null default now()
);

comment on table public.legal_sources_ingest is
  'Staging table for the n8n Supabase Vector Store node (WF-00). Rows are moved to legal_sources by trigger and deleted immediately.';

-- 2. Lock it down: service_role only (n8n uses the service_role key)
alter table public.legal_sources_ingest enable row level security;
revoke all on public.legal_sources_ingest from public, anon, authenticated;
grant select, insert, update, delete on public.legal_sources_ingest to service_role;

-- 3. Move staged row -> legal_sources (upsert on file_id + chunk_key)
create or replace function public.legal_sources_ingest_upsert()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  m jsonb := coalesce(new.metadata, '{}'::jsonb);
begin
  if public.try_uuid(m ->> 'file_id') is null then
    raise exception 'legal_sources_ingest: metadata.file_id (valid UUID) is required';
  end if;
  if coalesce(m ->> 'chunk_key', '') = '' then
    raise exception 'legal_sources_ingest: metadata.chunk_key is required';
  end if;

  insert into public.legal_sources
    (file_id, chunk_key, source_type, title, article_number, ruling_number,
     heading, content, embedding, source_page)
  values (
    (m ->> 'file_id')::uuid,
    m ->> 'chunk_key',
    (m ->> 'source_type')::public.legal_source_type,
    m ->> 'title',
    nullif(m ->> 'article_number', ''),
    nullif(m ->> 'ruling_number', ''),
    nullif(m ->> 'heading', ''),
    new.content,
    new.embedding,
    nullif(m ->> 'source_page', '')::int)
  on conflict (file_id, chunk_key) do update
    set content     = excluded.content,
        embedding   = excluded.embedding,
        heading     = excluded.heading,
        source_page = excluded.source_page;

  delete from public.legal_sources_ingest where id = new.id;
  return null;
end;
$$;

revoke execute on function public.legal_sources_ingest_upsert() from public, anon, authenticated;

-- 4. Trigger
drop trigger if exists legal_sources_ingest_upsert on public.legal_sources_ingest;
create trigger legal_sources_ingest_upsert
after insert on public.legal_sources_ingest
for each row execute function public.legal_sources_ingest_upsert();

-- 5. Verify (optional, run manually):
--   select tgname from pg_trigger where tgname = 'legal_sources_ingest_upsert';
--   select count(*) from public.legal_sources_ingest;   -- should be 0 after a WF-00 run
