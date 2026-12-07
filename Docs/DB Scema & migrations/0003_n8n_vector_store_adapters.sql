-- =====================================================================
-- Mashoora.ai  |  Migration 0003: n8n Supabase Vector Store Adapters
-- Date   : 3 December 2026
-- Prereq : Run AFTER Mashoora_schema_v1.2.sql (0001) and
--          0002_workflow_review_updates.sql (0002).
-- Purpose:
--   n8n's built-in "Supabase Vector Store" node calls a match RPC with
--   the fixed LangChain signature:
--     (query_embedding vector(1536), match_count int, filter jsonb)
--   returning:
--     (id uuid, content text, metadata jsonb, similarity double precision)
--
--   These two thin adapter RPCs wrap Schema v1.2's match_case_chunks and
--   match_legal_sources so WF-03 and WF-05 can use the native n8n
--   Supabase Vector Store node WITHOUT weakening file isolation (FR-C5)
--   or legal-status filtering (FR-G3/G4).
-- =====================================================================

-- 1. Case chunks adapter (used by WF-05 Ask the Case AI Agent tool)
--    Requires filter = {"run_id": "<uuid>"} set via the node's Metadata Filter.
create or replace function public.match_case_chunks_n8n(
  query_embedding extensions.vector(1536),
  match_count     int   default 20,
  filter          jsonb default '{}'::jsonb
)
returns table (
  id         uuid,
  content    text,
  metadata   jsonb,
  similarity double precision
)
language plpgsql
stable
set search_path = public, extensions
as $$
declare
  v_run_id uuid := public.try_uuid(filter ->> 'run_id');
begin
  if v_run_id is null then
    raise exception 'match_case_chunks_n8n: filter.run_id (valid UUID) is required';
  end if;

  return query
    select
      m.chunk_id as id,
      m.content,
      jsonb_build_object(
        'chunk_id',    m.chunk_id,
        'document_id', m.document_id,
        'file_name',   m.file_name,
        'page_number', m.page_number,
        'quality',     m.quality
      ) as metadata,
      m.score as similarity
    from public.match_case_chunks(v_run_id, query_embedding, coalesce(match_count, 20)) m;
end;
$$;

-- 2. Legal library adapter (used by WF-03 Legal Retrieval)
--    Accepts filter = {"bucket": "main" | "not_yet_in_force" | "doctrine"}
--    (defaults to 'main').
create or replace function public.match_legal_sources_n8n(
  query_embedding extensions.vector(1536),
  match_count     int   default 10,
  filter          jsonb default '{}'::jsonb
)
returns table (
  id         uuid,
  content    text,
  metadata   jsonb,
  similarity double precision
)
language plpgsql
stable
set search_path = public, extensions
as $$
declare
  v_bucket_txt text := coalesce(filter ->> 'bucket', 'main');
  v_bucket     public.candidate_bucket;
begin
  if v_bucket_txt not in ('main', 'not_yet_in_force', 'doctrine') then
    raise exception 'match_legal_sources_n8n: invalid filter.bucket "%"', v_bucket_txt;
  end if;
  v_bucket := v_bucket_txt::public.candidate_bucket;

  return query
    select
      m.legal_source_id as id,
      m.content,
      jsonb_build_object(
        'legal_source_id', m.legal_source_id,
        'bucket',          m.bucket,
        'source_type',     m.source_type,
        'title',           m.title,
        'article_number',  m.article_number,
        'ruling_number',   m.ruling_number,
        'status',          m.status,
        'effective_from',  m.effective_from,
        'source_page',     m.source_page
      ) as metadata,
      m.score as similarity
    from public.match_legal_sources(query_embedding, v_bucket, coalesce(match_count, 10)) m;
end;
$$;

-- 3. Privileges (service_role only — per Schema v1.2 section 16)
revoke execute on function public.match_case_chunks_n8n(extensions.vector, int, jsonb)   from public, anon, authenticated;
revoke execute on function public.match_legal_sources_n8n(extensions.vector, int, jsonb) from public, anon, authenticated;

grant execute on function public.match_case_chunks_n8n(extensions.vector, int, jsonb)    to service_role;
grant execute on function public.match_legal_sources_n8n(extensions.vector, int, jsonb)  to service_role;