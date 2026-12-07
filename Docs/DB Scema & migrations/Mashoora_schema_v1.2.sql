-- =====================================================================
-- Mashoora.ai  |  Database schema v1.2 (final, complete)  |  2 December 2026
-- Target : Supabase (PostgreSQL 15+) with pgvector.
-- Run    : ONCE on a fresh project (SQL editor, or as the first migration),
--          then Mashoora_seed_legal_library.sql, then (optionally, on a
--          scratch project) Mashoora_schema_tests.sql.
-- Spec   : Mashoora_PRD_v1.0 (FR-A1 .. FR-L2, decisions D1 .. D22).
--
-- DECIDE BEFORE RUNNING (open item O7): the embedding size. This file uses
-- 1536 dimensions (OpenAI text-embedding-3-small, or Gemini embedding with
-- outputDimensionality = 1536). To change it, search-and-replace
-- "vector(1536)" before the first run. Changing it later means re-embedding.
--
-- Conventions
--   * Every user-owned table carries case_id and owner_id. Composite
--     foreign keys (id, case_id, owner_id) make it impossible for a row to
--     point at a parent that belongs to another case or another user.
--   * The browser (role "authenticated") may only READ its own rows, plus a
--     few narrow writes (column-level grants in section 16). Everything
--     else is written by Express / n8n with the service_role key.
--   * n8n receives a run_id and nothing else. The file selection is read
--     from the frozen table run_documents (via get_run_* functions), never
--     from a list of IDs sent by the client.
--   * The database is the last line of defence: citation validity, run
--     state, output ownership and file isolation are enforced by
--     constraints and triggers, not by prompts or by workflow discipline.
--   * Browser queries must list columns explicitly (no select *) on
--     document_chunks, legal_sources and legal_source_files: embeddings and
--     search vectors are deliberately not readable by the browser.
--
-- Changes in v1.2 (on top of v1.1)
--   FIXED  normalize_arabic deleted Arabic-Indic digits (the diacritics range
--          U+064B-U+0670 also covers U+0660-U+0669), so "المادة ١٢" never
--          matched "المادة 12". Ranges are now explicit and written as \u escapes.
--   FIXED  arabic_or_tsquery token class included Arabic punctuation; letters only now.
--   FIXED  run_documents / run_notes foreign keys are now DEFERRABLE INITIALLY
--          DEFERRED: deleting a whole case no longer depends on the order in
--          which PostgreSQL fires the cascades; deleting a used file alone is
--          still refused (at commit).
--   FIXED  runs.parent_run_id was ON DELETE SET NULL but the immutability trigger
--          forbids changing it; now NO ACTION (history is never silently edited).
--   FIXED  start_run kept the FIRST started_at, so duration_ms of a retried run
--          included the waiting time; every attempt now sets started_at.
--   FIXED  fail_run no longer carries the no-op "progress = progress".
--   ADDED  analysis needs at least one accepted legal source (FR-G6); explicit
--          opt-out with params.skip_legal = true.
--   ADDED  legal_sources refuses a record whose status is 'unknown' (D18, FR-G2).
--   ADDED  start_document / fail_document (FR-B5..B7), cancel_run, purge_run_outputs.
--   ADDED  run_history exposes params (the question of an "ask" run).
--   ADDED  scheduling note for fail_stale_runs; treatment column readable (policy).
--
-- Schedule once after the first run (Supabase: Database > Extensions > pg_cron):
--   select cron.schedule('mashoora-stale-runs', '*/5 * * * *', $$select public.fail_stale_runs(30)$$);
-- =====================================================================

create extension if not exists vector with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Enumerated types
-- ---------------------------------------------------------------------
create type public.doc_status        as enum ('pending','processing','ready','needs_review','failed');
create type public.page_status       as enum ('processing','ready','failed');
create type public.page_quality      as enum ('ok','low_confidence','handwritten','unreadable');
create type public.extraction_method as enum ('text_layer','ocr');
create type public.run_task_type     as enum ('summary','timeline','retrieval','analysis','ask');
create type public.run_status        as enum ('queued','running','succeeded','failed','canceled');
create type public.error_kind        as enum ('temporary','permanent');
create type public.review_status     as enum ('ai_extracted','needs_review','confirmed','rejected');
create type public.review_flag       as enum ('no_citation','invalid_citation','conflicting_date','low_ocr_quality','handwritten_source','ambiguous_date');
create type public.date_precision    as enum ('exact','month','year','approximate','unknown');
create type public.event_type        as enum ('incident','arrest','search','police_report','prosecution_interrogation',
                                              'detention_order','detention_renewal','referral','hearing','forensic_report','other');
create type public.summary_section   as enum ('overview','facts','parties','charges','dates','places','amounts','other');
create type public.analysis_section  as enum ('facts_summary','parties','charges','contradictions','defense_points',
                                              'missing_evidence','follow_up_questions');
create type public.analysis_basis    as enum ('explicit','inference');
create type public.legal_source_type as enum ('legislation','case_law','doctrine');
create type public.legal_status      as enum ('in_force','not_yet_in_force','repealed','unknown');
create type public.corpus_treatment  as enum ('index','reference_only','exclude');
create type public.candidate_bucket  as enum ('main','not_yet_in_force','doctrine');
create type public.citation_kind     as enum ('document','legal_source','note');

-- ---------------------------------------------------------------------
-- 2. Helper functions that do not touch tables
-- ---------------------------------------------------------------------

-- Arabic normalisation used for search AND for validating citation excerpts.
--   1. NFKC: turns presentation forms and ligatures (U+FB50-FDFF, U+FE70-FEFF,
--      lam-alef, ...) into base letters - what a garbled PDF text layer produces.
--   2. Removes diacritics (U+064B-U+065F), superscript alef (U+0670), tatweel
--      (U+0640) and invisible bidi / zero-width marks.
--      NOTE: the range must stop at U+065F. U+0660-U+0669 are the Arabic-Indic DIGITS.
--   3. Unifies alef forms, alef maqsura and teh marbuta; maps Arabic-Indic and
--      Persian digits to ASCII; lower-cases Latin; collapses whitespace.
-- \u escapes are interpreted by the regex engine itself (standard_conforming_strings = on).
create or replace function public.normalize_arabic(t text)
returns text
language sql
immutable
parallel safe
as $$
  select btrim(
    regexp_replace(
      translate(
        lower(regexp_replace(normalize(coalesce(t, ''), NFKC),
              '[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]', '', 'g')),
        'أإآٱىة' || '٠١٢٣٤٥٦٧٨٩' || '۰۱۲۳۴۵۶۷۸۹',
        'اااايه' || '0123456789'  || '0123456789'
      ),
      '\s+', ' ', 'g'
    )
  );
$$;

-- "word1 | word2 | ..." query for keyword fallback search. OR semantics + ts_rank
-- is what a long list of case facts needs (plainto_tsquery would require ALL words).
-- Tokens are Latin letters, ASCII digits and Arabic LETTERS only (U+0621-U+064A,
-- U+0671-U+06D3), so Arabic punctuation can never reach to_tsquery.
create or replace function public.arabic_or_tsquery(p_query text)
returns tsquery
language plpgsql
immutable
as $$
declare
  v_terms text;
begin
  select string_agg(tok, ' | ')
    into v_terms
    from (select distinct tok
            from regexp_split_to_table(public.normalize_arabic(p_query),
                                       '[^0-9A-Za-z\u0621-\u064A\u0671-\u06D3]+') tok
           where length(tok) >= 2
           limit 40) s;
  if v_terms is null then
    return null;
  end if;
  return to_tsquery('simple', v_terms);
end;
$$;

-- Returns NULL instead of raising when the text is not a UUID (model output is untrusted).
create or replace function public.try_uuid(t text)
returns uuid
language plpgsql
immutable
as $$
begin
  return t::uuid;
exception when others then
  return null;
end;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Union of two flag arrays, without duplicates, in a stable order.
create or replace function public.merge_flags(a public.review_flag[], b public.review_flag[])
returns public.review_flag[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct x order by x), '{}'::public.review_flag[])
    from unnest(coalesce(a, '{}'::public.review_flag[]) || coalesce(b, '{}'::public.review_flag[])) x;
$$;

-- The status a legal record has TODAY. The stored status is the editorial truth;
-- this adds the dates, so Law 174/2025 appears as in force by itself on its
-- effective date, and a repealed text drops out by itself (FR-G3, FR-G4).
create or replace function public.legal_effective_status(
  p_status public.legal_status, p_from date, p_to date, p_on date default current_date)
returns public.legal_status
language sql
stable
as $$
  select case
    when p_status = 'repealed'                                                   then 'repealed'::public.legal_status
    when p_to   is not null and p_to   <  p_on                                   then 'repealed'::public.legal_status
    when p_status = 'not_yet_in_force' and p_from is not null and p_from <= p_on then 'in_force'::public.legal_status
    when p_status = 'in_force'         and p_from is not null and p_from >  p_on then 'not_yet_in_force'::public.legal_status
    else p_status
  end;
$$;

-- ---------------------------------------------------------------------
-- 3. Users and cases
-- ---------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  full_name          text,
  preferred_language text not null default 'ar' check (preferred_language in ('ar','en')),
  created_at         timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.cases (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title       text not null check (length(btrim(title)) > 0),
  case_number text,
  court       text,
  description text,
  status      text not null default 'active' check (status in ('active','archived')),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, owner_id)
);
create index cases_owner_idx on public.cases (owner_id, status, created_at desc);
create trigger cases_updated_at before update on public.cases
  for each row execute function public.set_updated_at();

create or replace function public.cases_sync_archive()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'archived' and old.status <> 'archived' then
    new.archived_at := now();
  elsif new.status = 'active' then
    new.archived_at := null;
  end if;
  return new;
end;
$$;
create trigger cases_sync_archive before update of status on public.cases
  for each row execute function public.cases_sync_archive();

-- ---------------------------------------------------------------------
-- 4. Documents, pages, chunks
-- ---------------------------------------------------------------------
create table public.case_documents (
  id                uuid primary key default gen_random_uuid(),
  case_id           uuid not null,
  owner_id          uuid not null,
  file_name         text not null,
  storage_path      text not null unique,          -- {owner_id}/{case_id}/{document_id}/{file_name}
  mime_type         text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes        bigint not null check (size_bytes > 0),
  sha256            text,                           -- FR-B8: duplicate warning, not a unique constraint
  status            public.doc_status not null default 'pending',
  status_message    text,                           -- readable message, never case text (FR-L2)
  error_kind        public.error_kind,
  attempt           int not null default 0,
  extraction_method text check (extraction_method in ('text_layer','ocr','mixed')),
  page_count        int check (page_count is null or page_count >= 0),
  pages_done        int not null default 0 check (pages_done >= 0),     -- kept by trigger
  pages_flagged     int not null default 0 check (pages_flagged >= 0),  -- kept by trigger
  uploaded_at       timestamptz not null default now(),
  processed_at      timestamptz,
  deleted_at        timestamptz,                    -- soft delete keeps run history intact
  unique (id, case_id, owner_id),
  foreign key (case_id, owner_id) references public.cases (id, owner_id) on delete cascade
);
create index case_documents_case_idx on public.case_documents (case_id, uploaded_at) where deleted_at is null;
create index case_documents_owner_idx on public.case_documents (owner_id);
create index case_documents_sha_idx on public.case_documents (case_id, sha256);

create table public.document_pages (
  id                uuid primary key default gen_random_uuid(),
  document_id       uuid not null,
  case_id           uuid not null,
  owner_id          uuid not null,
  page_number       int  not null check (page_number >= 1),
  status            public.page_status not null default 'ready',
  text              text not null default '',
  extraction_method public.extraction_method,        -- null only while a page is processing or failed
  ocr_confidence    numeric(4,3) check (ocr_confidence is null or ocr_confidence between 0 and 1),
  quality           public.page_quality not null default 'ok',
  quality_notes     text,
  quality_metrics   jsonb,                           -- 7.8: arabic share, presentation-form share, avg word length
  error_message     text,
  created_at        timestamptz not null default now(),
  unique (document_id, page_number),                 -- idempotent re-processing: upsert on this key
  check (status <> 'ready' or extraction_method is not null),
  foreign key (document_id, case_id, owner_id)
    references public.case_documents (id, case_id, owner_id) on delete cascade
);
create index document_pages_owner_idx on public.document_pages (owner_id);

-- A chunk never crosses a page boundary, so every citation has exactly one page.
create table public.document_chunks (
  id                 uuid primary key default gen_random_uuid(),
  document_id        uuid not null,
  case_id            uuid not null,
  owner_id           uuid not null,
  page_number        int  not null,
  ordinal            int  not null check (ordinal >= 0),
  content            text not null check (length(btrim(content)) > 0),
  content_normalized text generated always as (public.normalize_arabic(content)) stored,
  fts                tsvector generated always as (to_tsvector('simple', public.normalize_arabic(content))) stored,
  embedding          extensions.vector(1536),     -- dimension fixed by provider choice (open item O7)
  token_count        int,
  created_at         timestamptz not null default now(),
  unique (document_id, page_number, ordinal),      -- stable chunk key: upsert on it, never delete+insert
  unique (id, document_id),
  foreign key (document_id, page_number) references public.document_pages (document_id, page_number) on delete cascade,
  foreign key (document_id, case_id, owner_id)
    references public.case_documents (id, case_id, owner_id) on delete cascade
);
create index document_chunks_doc_page_idx on public.document_chunks (document_id, page_number, ordinal);
create index document_chunks_owner_idx on public.document_chunks (owner_id);
create index document_chunks_fts_idx on public.document_chunks using gin (fts);
create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- pages_done / pages_flagged are derived, never written by hand. Statement-level
-- triggers: a 50-page batch is ONE update of case_documents and ONE Realtime event.
create or replace function public.refresh_document_counters_new()
returns trigger
language plpgsql
as $$
begin
  update public.case_documents d
     set pages_done = s.done, pages_flagged = s.flagged
    from (select p.document_id,
                 (count(*) filter (where p.status = 'ready'))::int                        as done,
                 (count(*) filter (where p.status = 'ready' and p.quality <> 'ok'))::int  as flagged
            from public.document_pages p
           where p.document_id in (select document_id from new_rows)
           group by p.document_id) s
   where d.id = s.document_id
     and (d.pages_done, d.pages_flagged) is distinct from (s.done, s.flagged);
  return null;
end;
$$;

create or replace function public.refresh_document_counters_old()
returns trigger
language plpgsql
as $$
begin
  update public.case_documents d
     set pages_done = coalesce(s.done, 0), pages_flagged = coalesce(s.flagged, 0)
    from (select o.document_id,
                 (select (count(*) filter (where p.status = 'ready'))::int
                    from public.document_pages p where p.document_id = o.document_id) as done,
                 (select (count(*) filter (where p.status = 'ready' and p.quality <> 'ok'))::int
                    from public.document_pages p where p.document_id = o.document_id) as flagged
            from (select distinct document_id from old_rows) o) s
   where d.id = s.document_id;
  return null;
end;
$$;

create trigger document_pages_counters_ins after insert on public.document_pages
  referencing new table as new_rows for each statement execute function public.refresh_document_counters_new();
create trigger document_pages_counters_upd after update on public.document_pages
  referencing new table as new_rows for each statement execute function public.refresh_document_counters_new();
create trigger document_pages_counters_del after delete on public.document_pages
  referencing old table as old_rows for each statement execute function public.refresh_document_counters_old();

-- ---------------------------------------------------------------------
-- 5. Legal library (shared, read-only for users)
-- ---------------------------------------------------------------------
create table public.legal_source_files (
  id               uuid primary key default gen_random_uuid(),
  file_name        text not null unique,
  title            text not null,
  source_type      public.legal_source_type not null,
  jurisdiction     text not null default 'EG',
  law_number       text,
  law_year         int,
  version_label    text,                          -- e.g. 'as amended to 2020'
  status           public.legal_status not null default 'unknown',
  effective_from   date,
  effective_to     date,
  status_note      text,
  treatment        public.corpus_treatment not null default 'index',
  treatment_reason text,
  duplicate_of     uuid references public.legal_source_files(id),
  page_count       int,
  is_scanned       boolean,
  text_layer_ok    boolean,                       -- result of the 7.8 quality check
  quality_metrics  jsonb,
  language         text not null default 'ar',
  storage_path     text,
  license_note     text,
  ingestion_status text not null default 'not_started'
                   check (ingestion_status in ('not_started','processing','indexed','failed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (effective_to is null or effective_from is null or effective_to >= effective_from)
);
create trigger legal_source_files_updated_at before update on public.legal_source_files
  for each row execute function public.set_updated_at();

create table public.legal_sources (
  id                 uuid primary key default gen_random_uuid(),
  file_id            uuid not null references public.legal_source_files(id) on delete cascade,
  chunk_key          text not null,               -- natural key, e.g. 'EG-CPP-150-1950:art:12'
  source_type        public.legal_source_type not null,
  jurisdiction       text not null,               -- inherited from the file when omitted (trigger)
  title              text not null,               -- law name, or court and ruling title
  law_number         text,
  law_year           int,
  article_number     text,                        -- text: '12', '12 مكرر'
  ruling_number      text,                        -- Cassation appeal number
  judicial_year      text,
  ruling_date        date,
  court              text,
  heading            text,
  principle_text     text,                        -- Cassation principle, where extracted
  content            text not null check (length(btrim(content)) > 0),
  content_normalized text generated always as (public.normalize_arabic(content)) stored,
  fts                tsvector generated always as (to_tsvector('simple', public.normalize_arabic(content))) stored,
  embedding          extensions.vector(1536),
  status             public.legal_status not null, -- inherited from the file when omitted (trigger)
  effective_from     date,
  effective_to       date,
  source_page        int,
  is_searchable      boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (file_id, chunk_key)                     -- idempotent re-ingestion (upsert on this key)
);
create index legal_sources_lookup_idx on public.legal_sources (law_number, law_year, article_number);
create index legal_sources_filter_idx on public.legal_sources (jurisdiction, source_type, status) where is_searchable;
create index legal_sources_fts_idx on public.legal_sources using gin (fts);
create index legal_sources_embedding_idx on public.legal_sources
  using hnsw (embedding extensions.vector_cosine_ops);
create trigger legal_sources_updated_at before update on public.legal_sources
  for each row execute function public.set_updated_at();

-- Fill defaults from the parent file; refuse files that must not be indexed (this is
-- what keeps the Gaza penal code and duplicate copies out of retrieval) and refuse
-- records without a known legal status (D18, FR-G2): an 'unknown' record would be
-- invisible to every retrieval bucket, so it is better to fail loudly at ingestion.
create or replace function public.legal_sources_before_insert()
returns trigger
language plpgsql
as $$
declare
  f public.legal_source_files%rowtype;
begin
  select * into f from public.legal_source_files where id = new.file_id;
  if not found then
    raise exception 'legal_sources: unknown file_id %', new.file_id;
  end if;
  if f.treatment <> 'index' then
    raise exception 'legal_sources: file "%" has treatment % and cannot be indexed', f.file_name, f.treatment;
  end if;
  new.source_type    := coalesce(new.source_type, f.source_type);
  new.jurisdiction   := coalesce(new.jurisdiction, f.jurisdiction);
  new.law_number     := coalesce(new.law_number, f.law_number);
  new.law_year       := coalesce(new.law_year, f.law_year);
  new.status         := coalesce(new.status, f.status);
  new.effective_from := coalesce(new.effective_from, f.effective_from);
  new.effective_to   := coalesce(new.effective_to, f.effective_to);
  if new.status = 'unknown' then
    raise exception 'legal_sources: file "%" has no legal status yet; set status (and effective_from) on the file first', f.file_name;
  end if;
  return new;
end;
$$;
create trigger legal_sources_before_insert before insert on public.legal_sources
  for each row execute function public.legal_sources_before_insert();

-- When a file's legal status, dates or treatment change (for example the
-- postponement of Law 174/2025, or deciding to exclude a file), push the change
-- to every record of that file. A file that is no longer 'index' disappears from
-- retrieval immediately.
create or replace function public.legal_source_files_sync()
returns trigger
language plpgsql
as $$
begin
  update public.legal_sources s
     set status         = new.status,
         effective_from = new.effective_from,
         effective_to   = new.effective_to,
         is_searchable  = (new.treatment = 'index')
   where s.file_id = new.id;
  return new;
end;
$$;
create trigger legal_source_files_sync
  after update of status, effective_from, effective_to, treatment on public.legal_source_files
  for each row execute function public.legal_source_files_sync();

-- ---------------------------------------------------------------------
-- 6. Runs (one row per AI task) and their frozen inputs
-- ---------------------------------------------------------------------
create table public.runs (
  id                uuid primary key default gen_random_uuid(),
  case_id           uuid not null,
  owner_id          uuid not null,
  task_type         public.run_task_type not null,
  status            public.run_status not null default 'queued',
  params            jsonb not null default '{}'::jsonb,   -- question, analysis_type, summary_id for retrieval, skip_legal, ...
  parent_run_id     uuid references public.runs(id),      -- NO ACTION: immutable history, never nulled by a cascade
  idempotency_key   text,
  n8n_execution_id  text,
  model_id          text,
  prompt_version    text,
  schema_version    text,
  progress          smallint not null default 0 check (progress between 0 and 100),
  error_code        text,
  error_message     text,                                 -- readable, never case text (FR-L2)
  error_kind        public.error_kind,
  attempt           int not null default 0,
  tokens_in         int,
  tokens_out        int,
  cost_estimate_usd numeric(10,4),
  created_at        timestamptz not null default now(),
  started_at        timestamptz,                          -- start of the CURRENT attempt
  heartbeat_at      timestamptz,
  finished_at       timestamptz,
  duration_ms       bigint generated always as
                    ((extract(epoch from (finished_at - started_at)) * 1000)::bigint) stored,
  unique (id, case_id, owner_id),
  foreign key (case_id, owner_id) references public.cases (id, owner_id) on delete cascade
);
create unique index runs_idempotency_idx on public.runs (case_id, idempotency_key) where idempotency_key is not null;
create index runs_case_idx on public.runs (case_id, created_at desc);
create index runs_owner_idx on public.runs (owner_id);
create index runs_active_idx on public.runs (status) where status in ('queued','running');
create index runs_parent_idx on public.runs (parent_run_id) where parent_run_id is not null;

-- The validated model output, kept apart from runs so that Realtime (which
-- publishes runs) stays light.
create table public.run_results (
  run_id     uuid primary key,
  case_id    uuid not null,
  owner_id   uuid not null,
  result     jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade
);
create index run_results_owner_idx on public.run_results (owner_id);

-- State machine + immutability of what defines a run (FR-H3, FR-H4, D7).
--   queued -> running | failed | canceled
--   running -> succeeded | failed | canceled
--   failed -> running            (retry, see start_run)
--   succeeded, canceled          final: nothing may change any more
create or replace function public.enforce_run_transitions()
returns trigger
language plpgsql
as $$
begin
  if new.case_id <> old.case_id or new.owner_id <> old.owner_id or new.task_type <> old.task_type
     or new.params is distinct from old.params
     or new.parent_run_id is distinct from old.parent_run_id
     or new.idempotency_key is distinct from old.idempotency_key
     or new.created_at <> old.created_at then
    raise exception 'run %: case, owner, task type, params, parent and key cannot change', old.id
      using errcode = 'check_violation';
  end if;

  if new.status <> old.status then
    if not ((old.status = 'queued'  and new.status in ('running','failed','canceled'))
         or (old.status = 'running' and new.status in ('succeeded','failed','canceled'))
         or (old.status = 'failed'  and new.status = 'running')) then
      raise exception 'run %: invalid status change % -> %', old.id, old.status, new.status
        using errcode = 'check_violation';
    end if;
  elsif old.status in ('succeeded','canceled') then
    raise exception 'run % is % and can no longer be modified', old.id, old.status
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger runs_enforce_transitions before update on public.runs
  for each row execute function public.enforce_run_transitions();

-- ---------------------------------------------------------------------
-- 7. Case outputs: events, notes, summaries, analysis, chat
-- ---------------------------------------------------------------------
create table public.case_events (
  id              uuid primary key default gen_random_uuid(),
  case_id         uuid not null,
  owner_id        uuid not null,
  run_id          uuid not null,
  parent_event_id uuid,                          -- FR-E6: a renewal points at its detention order
  event_type      public.event_type not null default 'other',
  title           text not null,
  description     text,
  date_start      date,
  date_end        date,
  date_precision  public.date_precision not null default 'unknown',
  date_text       text,                           -- the date as written in the source
  detention_days  int check (detention_days is null or detention_days > 0),
  conflict_group  uuid,                           -- events sharing a group contradict each other (FR-E3)
  review_status   public.review_status not null default 'ai_extracted',
  review_flags    public.review_flag[] not null default '{}',
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (date_end is null or date_start is null or date_end >= date_start),
  check (parent_event_id is null or parent_event_id <> id),
  unique (id, case_id, owner_id),
  unique (id, run_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade,
  foreign key (parent_event_id, run_id) references public.case_events (id, run_id) on delete set null (parent_event_id)
);
create index case_events_case_idx on public.case_events (case_id, run_id, date_start);
create index case_events_owner_idx on public.case_events (owner_id);
create index case_events_conflict_idx on public.case_events (conflict_group) where conflict_group is not null;
create trigger case_events_updated_at before update on public.case_events
  for each row execute function public.set_updated_at();

-- Notes are soft-deleted: a run that used a note keeps a valid reference (and its
-- citations) for ever. A hard delete would silently remove citations of past runs.
create table public.case_notes (
  id          uuid primary key default gen_random_uuid(),
  case_id     uuid not null,
  owner_id    uuid not null default auth.uid(),
  document_id uuid,
  event_id    uuid,
  body        text not null check (length(btrim(body)) > 0),
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, case_id, owner_id),
  foreign key (case_id, owner_id) references public.cases (id, owner_id) on delete cascade,
  foreign key (document_id, case_id, owner_id) references public.case_documents (id, case_id, owner_id) on delete cascade,
  foreign key (event_id, case_id, owner_id) references public.case_events (id, case_id, owner_id) on delete set null (event_id)
);
create index case_notes_case_idx on public.case_notes (case_id, created_at desc) where deleted_at is null;
create index case_notes_owner_idx on public.case_notes (owner_id);
create trigger case_notes_updated_at before update on public.case_notes
  for each row execute function public.set_updated_at();

-- Used inputs are protected: a document or note that a run used cannot be hard-deleted
-- by itself. The foreign keys are DEFERRABLE INITIALLY DEFERRED so the check happens at
-- COMMIT: deleting a whole case (which cascades to runs AND documents, in whatever order
-- PostgreSQL fires the cascades) works, deleting a single used document does not.
create table public.run_documents (
  run_id      uuid not null,
  document_id uuid not null,
  case_id     uuid not null,
  owner_id    uuid not null,
  primary key (run_id, document_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade,
  foreign key (document_id, case_id, owner_id) references public.case_documents (id, case_id, owner_id)
    on delete no action deferrable initially deferred
);
create index run_documents_doc_idx on public.run_documents (document_id);

create table public.run_notes (
  run_id   uuid not null,
  note_id  uuid not null,
  case_id  uuid not null,
  owner_id uuid not null,
  primary key (run_id, note_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade,
  foreign key (note_id, case_id, owner_id) references public.case_notes (id, case_id, owner_id)
    on delete no action deferrable initially deferred
);
create index run_notes_note_idx on public.run_notes (note_id);

create table public.run_legal_sources (
  run_id          uuid not null,
  legal_source_id uuid not null references public.legal_sources(id) on delete restrict,
  case_id         uuid not null,
  owner_id        uuid not null,
  primary key (run_id, legal_source_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade
);

-- Results of a retrieval run: the lawyer ticks or unticks `accepted` (FR-G6, FR-G7).
create table public.run_legal_candidates (
  id              uuid primary key default gen_random_uuid(),
  run_id          uuid not null,
  case_id         uuid not null,
  owner_id        uuid not null,
  legal_source_id uuid not null references public.legal_sources(id) on delete restrict,
  bucket          public.candidate_bucket not null default 'main',
  rank            int  not null check (rank >= 1),
  score           real,
  accepted        boolean,                        -- null = not decided yet
  decided_at      timestamptz,
  unique (run_id, legal_source_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade
);
create index run_legal_candidates_case_idx on public.run_legal_candidates (case_id, accepted);
create index run_legal_candidates_owner_idx on public.run_legal_candidates (owner_id);

-- `overview` is a convenience copy assembled from the 'overview' claims. The claims
-- (which carry citations) are the authority, never this text on its own.
create table public.case_summaries (
  id              uuid primary key default gen_random_uuid(),
  case_id         uuid not null,
  owner_id        uuid not null,
  run_id          uuid not null unique,
  version         int  not null default 0,        -- assigned by trigger
  overview        text,
  edited_overview text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (case_id, version),
  unique (id, case_id, owner_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade
);
create index case_summaries_owner_idx on public.case_summaries (owner_id);
create trigger case_summaries_updated_at before update on public.case_summaries
  for each row execute function public.set_updated_at();

create or replace function public.case_summaries_assign_version()
returns trigger
language plpgsql
as $$
begin
  select coalesce(max(version), 0) + 1 into new.version from public.case_summaries where case_id = new.case_id;
  return new;
end;
$$;
create trigger case_summaries_assign_version before insert on public.case_summaries
  for each row execute function public.case_summaries_assign_version();

create table public.summary_claims (
  id            uuid primary key default gen_random_uuid(),
  summary_id    uuid not null,
  case_id       uuid not null,
  owner_id      uuid not null,
  section       public.summary_section not null,
  ordinal       int not null check (ordinal >= 0),
  claim_text    text not null,
  data          jsonb not null default '{}'::jsonb,   -- structured fields, e.g. {"name": "...", "role": "accused"}
  edited_text   text,
  review_status public.review_status not null default 'ai_extracted',
  review_flags  public.review_flag[] not null default '{}',
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (summary_id, section, ordinal),
  unique (id, case_id, owner_id),
  -- FR-D2: roles come from the allowed list
  constraint summary_claims_party_role check (
    section <> 'parties'
    or coalesce(data ->> 'role', '') in ('accused','victim','witness','arresting_officer','prosecutor','other')),
  foreign key (summary_id, case_id, owner_id) references public.case_summaries (id, case_id, owner_id) on delete cascade
);
create index summary_claims_owner_idx on public.summary_claims (owner_id);
create trigger summary_claims_updated_at before update on public.summary_claims
  for each row execute function public.set_updated_at();

create table public.analysis_items (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null,
  case_id       uuid not null,
  owner_id      uuid not null,
  section       public.analysis_section not null,
  ordinal       int not null check (ordinal >= 0),
  text          text not null,
  basis         public.analysis_basis not null default 'inference',
  review_status public.review_status not null default 'ai_extracted',
  review_flags  public.review_flag[] not null default '{}',
  created_at    timestamptz not null default now(),
  unique (run_id, section, ordinal),
  unique (id, case_id, owner_id),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade
);
create index analysis_items_owner_idx on public.analysis_items (owner_id);

create table public.chat_messages (
  id           uuid primary key default gen_random_uuid(),
  case_id      uuid not null,
  owner_id     uuid not null,
  run_id       uuid,
  role         text not null check (role in ('user','assistant')),
  content      text not null,
  not_found    boolean not null default false,     -- FR-I1: "not in the selected files" is a valid, uncited answer
  review_flags public.review_flag[] not null default '{}',
  created_at   timestamptz not null default now(),
  unique (id, case_id, owner_id),
  foreign key (case_id, owner_id) references public.cases (id, owner_id) on delete cascade,
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade
);
create index chat_messages_case_idx on public.chat_messages (case_id, created_at);
create index chat_messages_owner_idx on public.chat_messages (owner_id);
create index chat_messages_run_idx on public.chat_messages (run_id) where run_id is not null;

-- ---------------------------------------------------------------------
-- 8. Citations (one table for events, summary claims, analysis items, answers)
-- ---------------------------------------------------------------------
create table public.citations (
  id               uuid primary key default gen_random_uuid(),
  case_id          uuid not null,
  owner_id         uuid not null,
  run_id           uuid not null,
  event_id         uuid,
  summary_claim_id uuid,
  analysis_item_id uuid,
  chat_message_id  uuid,
  kind             public.citation_kind not null,
  document_id      uuid,
  chunk_id         uuid,
  page_number      int,                           -- filled from the chunk by trigger
  file_name        text,                          -- filled from the document by trigger
  legal_source_id  uuid references public.legal_sources(id) on delete restrict,
  note_id          uuid,
  quoted_excerpt   text not null check (length(btrim(quoted_excerpt)) > 0),
  created_at       timestamptz not null default now(),
  constraint citations_one_owner check (num_nonnulls(event_id, summary_claim_id, analysis_item_id, chat_message_id) = 1),
  constraint citations_kind_fields check (
       (kind = 'document'     and chunk_id is not null and document_id is not null and legal_source_id is null and note_id is null)
    or (kind = 'legal_source' and legal_source_id is not null and chunk_id is null and document_id is null and note_id is null)
    or (kind = 'note'         and note_id is not null and chunk_id is null and document_id is null and legal_source_id is null)),
  foreign key (run_id, case_id, owner_id) references public.runs (id, case_id, owner_id) on delete cascade,
  foreign key (event_id, case_id, owner_id) references public.case_events (id, case_id, owner_id) on delete cascade,
  foreign key (summary_claim_id, case_id, owner_id) references public.summary_claims (id, case_id, owner_id) on delete cascade,
  foreign key (analysis_item_id, case_id, owner_id) references public.analysis_items (id, case_id, owner_id) on delete cascade,
  foreign key (chat_message_id, case_id, owner_id) references public.chat_messages (id, case_id, owner_id) on delete cascade,
  foreign key (chunk_id, document_id) references public.document_chunks (id, document_id) on delete cascade,
  foreign key (document_id, case_id, owner_id) references public.case_documents (id, case_id, owner_id) on delete cascade,
  foreign key (note_id, case_id, owner_id) references public.case_notes (id, case_id, owner_id) on delete cascade
);
create index citations_event_idx on public.citations (event_id) where event_id is not null;
create index citations_claim_idx on public.citations (summary_claim_id) where summary_claim_id is not null;
create index citations_item_idx on public.citations (analysis_item_id) where analysis_item_id is not null;
create index citations_message_idx on public.citations (chat_message_id) where chat_message_id is not null;
create index citations_run_idx on public.citations (run_id);
create index citations_owner_idx on public.citations (owner_id);
create index citations_chunk_idx on public.citations (chunk_id) where chunk_id is not null;
create index citations_legal_idx on public.citations (legal_source_id) where legal_source_id is not null;

create table public.audit_events (
  id          bigint generated always as identity primary key,
  owner_id    uuid,
  case_id     uuid,
  event       text not null,
  entity_type text,
  entity_id   uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_events_case_idx on public.audit_events (case_id, created_at desc);
create index audit_events_owner_idx on public.audit_events (owner_id);

-- ---------------------------------------------------------------------
-- 9. Integrity triggers (the database is the last line of defence)
-- ---------------------------------------------------------------------

-- 9.1 The selection of a run is frozen once the run leaves 'queued'.
--     (When a run is deleted by a cascade its row is already gone, so `found` is false
--     and the cascade passes; deleting a selection row of a live run is refused.)
create or replace function public.enforce_run_selection_frozen()
returns trigger
language plpgsql
as $$
declare
  v_run    uuid;
  v_status public.run_status;
begin
  if tg_op = 'DELETE' then v_run := old.run_id; else v_run := new.run_id; end if;
  select status into v_status from public.runs where id = v_run;
  if found and v_status <> 'queued' then
    raise exception 'run % has status %: its selection is frozen', v_run, v_status
      using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger run_documents_frozen before insert or delete on public.run_documents
  for each row execute function public.enforce_run_selection_frozen();
create trigger run_notes_frozen before insert or delete on public.run_notes
  for each row execute function public.enforce_run_selection_frozen();
create trigger run_legal_sources_frozen before insert or delete on public.run_legal_sources
  for each row execute function public.enforce_run_selection_frozen();

-- 9.2 An output row may only be written by a run of the right kind, and only while
--     that run is 'running'. Together with 9.1 and the state machine this means a
--     finished run can never be altered or padded (FR-H4).
--     TG_ARGV[0] = the task type that owns this table.
create or replace function public.enforce_output_run()
returns trigger
language plpgsql
as $$
declare
  r public.runs%rowtype;
begin
  select * into r from public.runs where id = new.run_id;
  if not found then
    raise exception '%: unknown run %', tg_table_name, new.run_id using errcode = 'foreign_key_violation';
  end if;
  if r.task_type::text <> tg_argv[0] then
    raise exception '%: run % is a % run, expected %', tg_table_name, r.id, r.task_type, tg_argv[0]
      using errcode = 'check_violation';
  end if;
  if r.status <> 'running' then
    raise exception '%: run % is %, outputs can only be written while it is running (call start_run first)',
      tg_table_name, r.id, r.status using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger case_events_enforce_run before insert on public.case_events
  for each row execute function public.enforce_output_run('timeline');
create trigger case_summaries_enforce_run before insert on public.case_summaries
  for each row execute function public.enforce_output_run('summary');
create trigger analysis_items_enforce_run before insert on public.analysis_items
  for each row execute function public.enforce_output_run('analysis');
create trigger run_legal_candidates_enforce_run before insert on public.run_legal_candidates
  for each row execute function public.enforce_output_run('retrieval');

create or replace function public.enforce_chat_run()
returns trigger
language plpgsql
as $$
declare
  r public.runs%rowtype;
begin
  if new.run_id is null then
    return new;
  end if;
  select * into r from public.runs where id = new.run_id;
  if r.task_type <> 'ask' then
    raise exception 'chat_messages: run % is a % run, expected ask', r.id, r.task_type
      using errcode = 'check_violation';
  end if;
  if new.role = 'assistant' and r.status <> 'running' then
    raise exception 'chat_messages: answers can only be written while run % is running', r.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger chat_messages_enforce_run before insert on public.chat_messages
  for each row execute function public.enforce_chat_run();

-- 9.3 Stamp review and decision times. Only the lawyer's decisions count:
--     automatic flagging (needs_review) is not a review.
create or replace function public.stamp_reviewed_at()
returns trigger
language plpgsql
as $$
begin
  if new.review_status is distinct from old.review_status then
    new.reviewed_at := case when new.review_status in ('confirmed','rejected') then now() else null end;
  end if;
  return new;
end;
$$;
create trigger case_events_reviewed_at before update on public.case_events
  for each row execute function public.stamp_reviewed_at();
create trigger summary_claims_reviewed_at before update on public.summary_claims
  for each row execute function public.stamp_reviewed_at();

create or replace function public.stamp_decided_at()
returns trigger
language plpgsql
as $$
begin
  if new.accepted is distinct from old.accepted then
    new.decided_at := now();
  end if;
  return new;
end;
$$;
create trigger run_legal_candidates_decided_at before update on public.run_legal_candidates
  for each row execute function public.stamp_decided_at();

-- ---------------------------------------------------------------------
-- 10. Citation checking (FR-F2): one function, used by the trigger and by n8n
-- ---------------------------------------------------------------------

-- The deterministic validator. Returns ok = false and a machine-readable reason
-- instead of raising, so the n8n code step can flag a claim as unsupported without
-- losing the rest of the batch. Minimum excerpt length (6 characters after
-- normalisation) stops a one-letter "excerpt" from matching almost any chunk.
create or replace function public.check_citation(
  p_run_id          uuid,
  p_kind            public.citation_kind,
  p_document_id     uuid,
  p_chunk_id        uuid,
  p_legal_source_id uuid,
  p_note_id         uuid,
  p_excerpt         text)
returns table (ok boolean, reason text, page_number int, file_name text)
language plpgsql
stable
set search_path = public
as $$
declare
  v_case    uuid;
  v_excerpt text := public.normalize_arabic(p_excerpt);
  v_norm    text;
  v_page    int;
  v_file    text;
begin
  select r.case_id into v_case from public.runs r where r.id = p_run_id;
  if v_case is null then
    return query select false, 'run_not_found', null::int, null::text; return;
  end if;
  if p_kind is null then
    return query select false, 'invalid_kind', null::int, null::text; return;
  end if;
  if length(v_excerpt) < 6 then
    return query select false, 'excerpt_too_short', null::int, null::text; return;
  end if;

  if p_kind = 'document' then
    if p_chunk_id is null or p_document_id is null then
      return query select false, 'missing_ids', null::int, null::text; return;
    end if;
    select c.content_normalized, c.page_number, d.file_name
      into v_norm, v_page, v_file
      from public.document_chunks c
      join public.case_documents d on d.id = c.document_id
     where c.id = p_chunk_id and c.document_id = p_document_id and c.case_id = v_case;
    if not found then
      return query select false, 'chunk_not_found', null::int, null::text; return;
    end if;
    if not exists (select 1 from public.run_documents rd
                    where rd.run_id = p_run_id and rd.document_id = p_document_id) then
      return query select false, 'document_not_selected', null::int, null::text; return;
    end if;
    if strpos(v_norm, v_excerpt) = 0 then
      return query select false, 'excerpt_not_in_chunk', null::int, null::text; return;
    end if;
    return query select true, null::text, v_page, v_file;

  elsif p_kind = 'legal_source' then
    if p_legal_source_id is null then
      return query select false, 'missing_ids', null::int, null::text; return;
    end if;
    select s.content_normalized into v_norm from public.legal_sources s where s.id = p_legal_source_id;
    if not found then
      return query select false, 'legal_source_not_found', null::int, null::text; return;
    end if;
    if not exists (select 1 from public.run_legal_sources rl
                    where rl.run_id = p_run_id and rl.legal_source_id = p_legal_source_id) then
      return query select false, 'legal_source_not_accepted', null::int, null::text; return;
    end if;
    if strpos(v_norm, v_excerpt) = 0 then
      return query select false, 'excerpt_not_in_legal_source', null::int, null::text; return;
    end if;
    return query select true, null::text, null::int, null::text;

  else  -- note
    if p_note_id is null then
      return query select false, 'missing_ids', null::int, null::text; return;
    end if;
    select public.normalize_arabic(n.body) into v_norm
      from public.case_notes n where n.id = p_note_id and n.case_id = v_case;
    if not found then
      return query select false, 'note_not_found', null::int, null::text; return;
    end if;
    if not exists (select 1 from public.run_notes rn
                    where rn.run_id = p_run_id and rn.note_id = p_note_id) then
      return query select false, 'note_not_selected', null::int, null::text; return;
    end if;
    if strpos(v_norm, v_excerpt) = 0 then
      return query select false, 'excerpt_not_in_note', null::int, null::text; return;
    end if;
    return query select true, null::text, null::int, null::text;
  end if;
end;
$$;

-- Bulk form for the n8n code step. Input: a JSON array of
--   {"kind":"document","document_id":"..","chunk_id":"..","excerpt":".."}
--   {"kind":"legal_source","legal_source_id":"..","excerpt":".."}
--   {"kind":"note","note_id":"..","excerpt":".."}
-- Output: one row per element (idx is 0-based) with ok / reason / page / file name.
-- Malformed UUIDs or kinds come back as a reason, they never raise.
create or replace function public.validate_citations(p_run_id uuid, p_citations jsonb)
returns table (idx int, ok boolean, reason text, page_number int, file_name text)
language sql
stable
set search_path = public
as $$
  select (j.ord - 1)::int, v.ok, v.reason, v.page_number, v.file_name
    from jsonb_array_elements(coalesce(p_citations, '[]'::jsonb)) with ordinality as j(e, ord)
   cross join lateral public.check_citation(
           p_run_id,
           case when j.e ->> 'kind' in ('document','legal_source','note')
                then (j.e ->> 'kind')::public.citation_kind end,
           public.try_uuid(j.e ->> 'document_id'),
           public.try_uuid(j.e ->> 'chunk_id'),
           public.try_uuid(j.e ->> 'legal_source_id'),
           public.try_uuid(j.e ->> 'note_id'),
           j.e ->> 'excerpt') v
   order by j.ord;
$$;

-- The same checker, enforced on every insert. Page number and file name are filled
-- from the chunk, so a model cannot invent them. The owning output (event, claim,
-- item, message) must belong to the same run as the citation.
create or replace function public.enforce_citation_scope()
returns trigger
language plpgsql
as $$
declare
  v        record;
  v_status public.run_status;
  v_ok     boolean;
begin
  select status into v_status from public.runs where id = new.run_id;
  if v_status is distinct from 'running' then
    raise exception 'citation: run % is %, citations can only be written while it is running',
      new.run_id, coalesce(v_status::text, 'missing') using errcode = 'check_violation';
  end if;

  select * into v from public.check_citation(new.run_id, new.kind, new.document_id, new.chunk_id,
                                             new.legal_source_id, new.note_id, new.quoted_excerpt);
  if not v.ok then
    raise exception 'citation rejected: %', v.reason using errcode = 'check_violation';
  end if;
  new.page_number := v.page_number;
  new.file_name   := v.file_name;

  if new.event_id is not null then
    select exists (select 1 from public.case_events e where e.id = new.event_id and e.run_id = new.run_id) into v_ok;
  elsif new.summary_claim_id is not null then
    select exists (select 1 from public.summary_claims c join public.case_summaries s on s.id = c.summary_id
                    where c.id = new.summary_claim_id and s.run_id = new.run_id) into v_ok;
  elsif new.analysis_item_id is not null then
    select exists (select 1 from public.analysis_items a where a.id = new.analysis_item_id and a.run_id = new.run_id) into v_ok;
  else
    select exists (select 1 from public.chat_messages m where m.id = new.chat_message_id and m.run_id = new.run_id) into v_ok;
  end if;
  if not v_ok then
    raise exception 'citation: the cited output does not belong to run %', new.run_id using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger citations_enforce_scope before insert on public.citations
  for each row execute function public.enforce_citation_scope();

-- ---------------------------------------------------------------------
-- 11. Run lifecycle: functions called by Express and n8n (service_role only)
-- ---------------------------------------------------------------------

-- 11.1 Create a run and freeze its inputs in one transaction (FR-C2, FR-C4, FR-C6).
--      Express passes the owner id taken from the verified JWT.
--      retrieval : needs params.summary_id (a summary of this case) and/or documents
--      ask       : needs params.question
--      analysis  : needs at least one accepted legal source (FR-G6), or an explicit
--                  params.skip_legal = true chosen by the lawyer
--      notes and legal sources are only allowed for analysis and ask; every legal
--      source must already be accepted by this lawyer (FR-G6).
create or replace function public.create_run(
  p_case_id           uuid,
  p_owner_id          uuid,
  p_task_type         public.run_task_type,
  p_document_ids      uuid[] default '{}',
  p_note_ids          uuid[] default '{}',
  p_legal_source_ids  uuid[] default '{}',
  p_params            jsonb  default '{}'::jsonb,
  p_idempotency_key   text   default null,
  p_parent_run_id     uuid   default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_run    uuid;
  v_docs   uuid[];
  v_notes  uuid[];
  v_srcs   uuid[];
  v_n      int;
  v_params jsonb := coalesce(p_params, '{}'::jsonb);
begin
  select coalesce(array_agg(distinct x), '{}') into v_docs  from unnest(coalesce(p_document_ids, '{}'))     x;
  select coalesce(array_agg(distinct x), '{}') into v_notes from unnest(coalesce(p_note_ids, '{}'))         x;
  select coalesce(array_agg(distinct x), '{}') into v_srcs  from unnest(coalesce(p_legal_source_ids, '{}')) x;

  if not exists (select 1 from cases where id = p_case_id and owner_id = p_owner_id and status = 'active') then
    raise exception 'create_run: case not found, not owned, or archived';
  end if;

  if p_idempotency_key is not null then
    select id into v_run from runs where case_id = p_case_id and idempotency_key = p_idempotency_key;
    if found then return v_run; end if;
  end if;

  if p_parent_run_id is not null and not exists (
       select 1 from runs where id = p_parent_run_id and case_id = p_case_id and owner_id = p_owner_id) then
    raise exception 'create_run: parent run does not belong to this case';
  end if;

  if p_task_type = 'retrieval' then
    if cardinality(v_docs) = 0 and not exists (
         select 1 from case_summaries s
          where s.id = public.try_uuid(v_params ->> 'summary_id') and s.case_id = p_case_id and s.owner_id = p_owner_id) then
      raise exception 'create_run: retrieval needs params.summary_id (a summary of this case) or selected documents';
    end if;
  elsif cardinality(v_docs) = 0 then
    raise exception 'create_run: no documents selected';
  end if;

  if p_task_type = 'ask' and length(btrim(coalesce(v_params ->> 'question', ''))) = 0 then
    raise exception 'create_run: ask needs params.question';
  end if;

  if p_task_type = 'analysis' and cardinality(v_srcs) = 0
     and coalesce(v_params ->> 'skip_legal', 'false') <> 'true' then
    raise exception 'create_run: analysis needs at least one accepted legal source (or params.skip_legal = true)';
  end if;

  select count(*) into v_n from case_documents
   where id = any (v_docs) and case_id = p_case_id and owner_id = p_owner_id
     and deleted_at is null and status in ('ready','needs_review');
  if v_n <> cardinality(v_docs) then
    raise exception 'create_run: invalid document selection (not in this case, deleted, or not ready)';
  end if;

  if cardinality(v_notes) > 0 then
    if p_task_type not in ('analysis','ask') then
      raise exception 'create_run: notes are only allowed for analysis and ask';
    end if;
    select count(*) into v_n from case_notes
     where id = any (v_notes) and case_id = p_case_id and owner_id = p_owner_id and deleted_at is null;
    if v_n <> cardinality(v_notes) then
      raise exception 'create_run: invalid note selection';
    end if;
  end if;

  if cardinality(v_srcs) > 0 then
    if p_task_type not in ('analysis','ask') then
      raise exception 'create_run: legal sources are only allowed for analysis and ask';
    end if;
    select count(distinct c.legal_source_id) into v_n
      from run_legal_candidates c
      join legal_sources s on s.id = c.legal_source_id and s.is_searchable
     where c.case_id = p_case_id and c.owner_id = p_owner_id
       and c.accepted is true and c.legal_source_id = any (v_srcs);
    if v_n <> cardinality(v_srcs) then
      raise exception 'create_run: every legal source must first be accepted by the lawyer';
    end if;
  end if;

  begin
    insert into runs (case_id, owner_id, task_type, params, parent_run_id, idempotency_key)
    values (p_case_id, p_owner_id, p_task_type, v_params, p_parent_run_id, p_idempotency_key)
    returning id into v_run;
  exception when unique_violation then
    -- two identical requests raced: the second one gets the first one's run
    select id into v_run from runs where case_id = p_case_id and idempotency_key = p_idempotency_key;
    return v_run;
  end;

  insert into run_documents (run_id, document_id, case_id, owner_id)
    select v_run, x, p_case_id, p_owner_id from unnest(v_docs) x;
  insert into run_notes (run_id, note_id, case_id, owner_id)
    select v_run, x, p_case_id, p_owner_id from unnest(v_notes) x;
  insert into run_legal_sources (run_id, legal_source_id, case_id, owner_id)
    select v_run, x, p_case_id, p_owner_id from unnest(v_srcs) x;

  insert into audit_events (owner_id, case_id, event, entity_type, entity_id, details)
  values (p_owner_id, p_case_id, 'run_created', 'run', v_run,
          jsonb_build_object('task_type', p_task_type, 'documents', cardinality(v_docs),
                             'notes', cardinality(v_notes), 'legal_sources', cardinality(v_srcs)));
  return v_run;
end;
$$;

-- 11.2 Removes everything a run wrote (used by a retry and by a cancel).
create or replace function public.purge_run_outputs(p_run_id uuid)
returns void
language plpgsql
set search_path = public
as $$
begin
  delete from citations            where run_id = p_run_id;
  delete from case_events          where run_id = p_run_id;
  delete from case_summaries       where run_id = p_run_id;   -- cascades to summary_claims
  delete from analysis_items       where run_id = p_run_id;
  delete from run_legal_candidates where run_id = p_run_id;
  delete from chat_messages        where run_id = p_run_id and role = 'assistant';
  delete from run_results          where run_id = p_run_id;
end;
$$;

-- 11.3 First call of every n8n workflow. Starts a queued run, or restarts a failed one.
--      A restart first deletes whatever the failed attempt wrote, so a retry can never
--      leave duplicates (FR-B7, FR-L1). Raises if a selected file has meanwhile been
--      deleted or is not usable any more; the workflow then calls fail_run (permanent).
create or replace function public.start_run(
  p_run_id         uuid,
  p_execution_id   text default null,
  p_model_id       text default null,
  p_prompt_version text default null,
  p_schema_version text default null)
returns public.runs
language plpgsql
set search_path = public
as $$
declare
  r public.runs%rowtype;
begin
  select * into r from runs where id = p_run_id for update;
  if not found then
    raise exception 'start_run: run % not found', p_run_id;
  end if;
  if r.status not in ('queued','failed') then
    raise exception 'start_run: run % is %, only queued or failed runs can be started', p_run_id, r.status;
  end if;

  if exists (select 1 from run_documents rd join case_documents d on d.id = rd.document_id
              where rd.run_id = p_run_id and (d.deleted_at is not null or d.status not in ('ready','needs_review'))) then
    raise exception 'start_run: a selected document is no longer available';
  end if;

  if r.status = 'failed' then
    perform purge_run_outputs(p_run_id);
  end if;

  update runs
     set status = 'running',
         attempt = attempt + 1,
         started_at = now(),
         heartbeat_at = now(),
         finished_at = null,
         progress = 0,
         error_code = null, error_message = null, error_kind = null,
         n8n_execution_id = coalesce(p_execution_id, n8n_execution_id),
         model_id = coalesce(p_model_id, model_id),
         prompt_version = coalesce(p_prompt_version, prompt_version),
         schema_version = coalesce(p_schema_version, schema_version)
   where id = p_run_id
   returning * into r;
  return r;
end;
$$;

-- 11.4 Progress for the UI (also the heartbeat used to detect dead runs).
create or replace function public.set_run_progress(p_run_id uuid, p_progress int)
returns void
language sql
set search_path = public
as $$
  update runs
     set progress = greatest(0, least(coalesce(p_progress, 0), 99)), heartbeat_at = now()
   where id = p_run_id and status = 'running';
$$;

-- 11.5 Flags that make FR-D3 and FR-E4 true by construction. Idempotent.
--      * no citation at all               -> no_citation
--      * cites a low-confidence page      -> low_ocr_quality
--      * cites a handwritten page         -> handwritten_source
--      * event in a conflict group        -> conflicting_date
--      Flagged items that are still 'ai_extracted' become 'needs_review'.
--      invalid_citation and ambiguous_date are set by n8n (it knows what it rejected).
create or replace function public.citation_flags(p_event uuid, p_claim uuid, p_item uuid, p_msg uuid)
returns public.review_flag[]
language sql
stable
set search_path = public
as $$
  with cit as (
    select c.kind, c.document_id, c.page_number
      from citations c
     where (p_event is not null and c.event_id = p_event)
        or (p_claim is not null and c.summary_claim_id = p_claim)
        or (p_item  is not null and c.analysis_item_id = p_item)
        or (p_msg   is not null and c.chat_message_id = p_msg)
  ), q as (
    select p.quality
      from cit join document_pages p on p.document_id = cit.document_id and p.page_number = cit.page_number
     where cit.kind = 'document'
  )
  select array_remove(array[
    case when not exists (select 1 from cit) then 'no_citation'::public.review_flag end,
    case when exists (select 1 from q where quality in ('low_confidence','unreadable')) then 'low_ocr_quality'::public.review_flag end,
    case when exists (select 1 from q where quality = 'handwritten') then 'handwritten_source'::public.review_flag end
  ], null);
$$;

create or replace function public.finalize_run_outputs(p_run_id uuid)
returns int
language plpgsql
set search_path = public
as $$
declare
  n     int;
  total int := 0;
begin
  update case_events e
     set review_flags  = merge_flags(e.review_flags, f.flags),
         review_status = case when e.review_status = 'ai_extracted' then 'needs_review' else e.review_status end
    from (select e2.id,
                 citation_flags(e2.id, null, null, null)
                   || case when e2.conflict_group is not null
                           then array['conflicting_date']::review_flag[] else '{}'::review_flag[] end as flags
            from case_events e2 where e2.run_id = p_run_id) f
   where e.id = f.id and cardinality(f.flags) > 0;
  get diagnostics n = row_count; total := total + n;

  update summary_claims c
     set review_flags  = merge_flags(c.review_flags, f.flags),
         review_status = case when c.review_status = 'ai_extracted' then 'needs_review' else c.review_status end
    from (select c2.id, citation_flags(null, c2.id, null, null) as flags
            from summary_claims c2 join case_summaries s on s.id = c2.summary_id
           where s.run_id = p_run_id) f
   where c.id = f.id and cardinality(f.flags) > 0;
  get diagnostics n = row_count; total := total + n;

  update analysis_items a
     set review_flags  = merge_flags(a.review_flags, f.flags),
         review_status = case when a.review_status = 'ai_extracted' then 'needs_review' else a.review_status end
    from (select a2.id, citation_flags(null, null, a2.id, null) as flags
            from analysis_items a2 where a2.run_id = p_run_id) f
   where a.id = f.id and cardinality(f.flags) > 0;
  get diagnostics n = row_count; total := total + n;

  update chat_messages m
     set review_flags = merge_flags(m.review_flags, f.flags)
    from (select m2.id, citation_flags(null, null, null, m2.id) as flags
            from chat_messages m2
           where m2.run_id = p_run_id and m2.role = 'assistant' and not m2.not_found) f
   where m.id = f.id and cardinality(f.flags) > 0;
  get diagnostics n = row_count; total := total + n;

  return total;
end;
$$;

-- 11.6 Last call of a successful workflow: flags, stores the validated output, closes the run.
create or replace function public.complete_run(
  p_run_id    uuid,
  p_result    jsonb,
  p_tokens_in int default null,
  p_tokens_out int default null,
  p_cost_usd  numeric default null)
returns public.runs
language plpgsql
set search_path = public
as $$
declare
  r public.runs%rowtype;
begin
  select * into r from runs where id = p_run_id for update;
  if not found then
    raise exception 'complete_run: run % not found', p_run_id;
  end if;
  if r.status <> 'running' then
    raise exception 'complete_run: run % is %, expected running', p_run_id, r.status;
  end if;

  perform finalize_run_outputs(p_run_id);

  insert into run_results (run_id, case_id, owner_id, result)
  values (p_run_id, r.case_id, r.owner_id, coalesce(p_result, '{}'::jsonb))
  on conflict (run_id) do update set result = excluded.result;

  update runs
     set status = 'succeeded', progress = 100, finished_at = now(),
         error_code = null, error_message = null, error_kind = null,
         tokens_in = coalesce(p_tokens_in, tokens_in),
         tokens_out = coalesce(p_tokens_out, tokens_out),
         cost_estimate_usd = coalesce(p_cost_usd, cost_estimate_usd)
   where id = p_run_id
   returning * into r;
  return r;
end;
$$;

-- 11.7 Error workflow (WF-06). Records the failure and tells the caller what to do next:
--      {"will_retry": true, "retry_after_seconds": 30|60|120, "attempt": n}
--      The status stays 'failed' until start_run is called again, so the UI never shows
--      a run that is not really doing anything. Messages must not contain case text (FR-L2).
create or replace function public.fail_run(
  p_run_id        uuid,
  p_error_code    text,
  p_error_message text,
  p_error_kind    public.error_kind default 'permanent',
  p_max_attempts  int default 3)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  r public.runs%rowtype;
  v_retry boolean;
begin
  select * into r from runs where id = p_run_id for update;
  if not found then
    raise exception 'fail_run: run % not found', p_run_id;
  end if;
  if r.status not in ('queued','running') then
    raise exception 'fail_run: run % is %, expected queued or running', p_run_id, r.status;
  end if;

  update runs
     set status = 'failed', finished_at = now(),
         error_code = p_error_code, error_message = left(p_error_message, 500), error_kind = p_error_kind
   where id = p_run_id
   returning * into r;

  v_retry := p_error_kind = 'temporary' and r.attempt < p_max_attempts;
  return jsonb_build_object('will_retry', v_retry, 'attempt', r.attempt,
                            'retry_after_seconds', case when v_retry then 30 * power(2, greatest(r.attempt - 1, 0))::int end);
end;
$$;

-- 11.8 Cancel a queued or running run. Whatever it already wrote is removed; late writes
--      from a still-running execution are refused by the triggers (the run is not 'running').
create or replace function public.cancel_run(p_run_id uuid, p_owner_id uuid default null)
returns public.runs
language plpgsql
set search_path = public
as $$
declare
  r public.runs%rowtype;
begin
  update runs
     set status = 'canceled', finished_at = now(),
         error_code = 'canceled', error_message = 'Canceled by the user.', error_kind = 'permanent'
   where id = p_run_id and status in ('queued','running')
     and (p_owner_id is null or owner_id = p_owner_id)
   returning * into r;
  if not found then
    raise exception 'cancel_run: run % not found, not owned, or already finished', p_run_id;
  end if;
  perform purge_run_outputs(p_run_id);
  return r;
end;
$$;

-- 11.9 Safety net for executions that died without reaching the error workflow.
--      Schedule it (see the note at the top) -> returns the failed run ids.
create or replace function public.fail_stale_runs(p_minutes int default 30)
returns setof uuid
language sql
set search_path = public
as $$
  update runs
     set status = 'failed', finished_at = now(), error_kind = 'temporary',
         error_code = 'stale_run', error_message = 'The run stopped reporting progress and was marked failed.'
   where status = 'running'
     and coalesce(heartbeat_at, started_at) < now() - make_interval(mins => greatest(p_minutes, 1))
  returning id;
$$;

-- 11.10 Document side of the same idea (WF-01).
--       start_document : pending/failed -> processing (retry-safe: pages are upserted on
--                        (document_id, page_number), chunks on (document_id, page, ordinal)).
--       finalize_document : call after the last page batch.
--       fail_document  : fatal problem before or outside page processing (bad file, ...).
create or replace function public.start_document(p_document_id uuid, p_page_count int default null)
returns public.case_documents
language plpgsql
set search_path = public
as $$
declare
  d public.case_documents%rowtype;
begin
  select * into d from case_documents where id = p_document_id and deleted_at is null for update;
  if not found then
    raise exception 'start_document: document % not found', p_document_id;
  end if;
  if d.status not in ('pending','failed') then
    raise exception 'start_document: document % is %, only pending or failed documents can be started', p_document_id, d.status;
  end if;
  update case_documents
     set status = 'processing', attempt = attempt + 1, status_message = null, error_kind = null,
         processed_at = null, page_count = coalesce(p_page_count, page_count)
   where id = p_document_id
   returning * into d;
  return d;
end;
$$;

create or replace function public.fail_document(
  p_document_id uuid, p_message text, p_error_kind public.error_kind default 'permanent')
returns void
language sql
set search_path = public
as $$
  update case_documents
     set status = 'failed', status_message = left(p_message, 500), error_kind = p_error_kind, processed_at = null
   where id = p_document_id and deleted_at is null;
$$;

-- failed page or missing pages -> failed; flagged pages -> needs_review; else ready.
create or replace function public.finalize_document(p_document_id uuid)
returns public.doc_status
language plpgsql
set search_path = public
as $$
declare
  v_expected int;
  v_ready    int;
  v_failed   int;
  v_flagged  int;
  v_methods  int;
  v_status   public.doc_status;
  v_msg      text;
begin
  select page_count into v_expected from case_documents where id = p_document_id;
  if not found then
    raise exception 'finalize_document: document % not found', p_document_id;
  end if;

  select count(*) filter (where status = 'ready'),
         count(*) filter (where status = 'failed'),
         count(*) filter (where status = 'ready' and quality <> 'ok'),
         count(distinct extraction_method) filter (where status = 'ready')
    into v_ready, v_failed, v_flagged, v_methods
    from document_pages where document_id = p_document_id;

  if v_ready = 0 then
    v_status := 'failed'; v_msg := 'No page could be extracted.';
  elsif v_failed > 0 or v_ready < coalesce(v_expected, v_ready) then
    v_status := 'failed';
    v_msg := format('%s of %s pages are ready; the others failed. Retry to process them.', v_ready, coalesce(v_expected, v_ready + v_failed));
  elsif v_flagged > 0 then
    v_status := 'needs_review'; v_msg := format('%s page(s) have low OCR confidence or handwriting.', v_flagged);
  else
    v_status := 'ready'; v_msg := null;
  end if;

  update case_documents
     set status = v_status, status_message = v_msg,
         error_kind = case when v_status = 'failed' then 'temporary'::error_kind end,
         extraction_method = case when v_methods > 1 then 'mixed'
                                  else (select min(p.extraction_method::text) from document_pages p
                                         where p.document_id = p_document_id and p.status = 'ready') end,
         processed_at = case when v_status = 'failed' then null else now() end
   where id = p_document_id;
  return v_status;
end;
$$;

-- ---------------------------------------------------------------------
-- 12. Reading a run's frozen inputs and searching inside them (service_role only)
--     File isolation lives HERE: every query joins run_documents, so unselected
--     files cannot reach a prompt, whatever the workflow does (FR-C5).
-- ---------------------------------------------------------------------

create or replace function public.get_run_documents(p_run_id uuid)
returns table (document_id uuid, file_name text, page_count int, status public.doc_status, pages_flagged int)
language sql
stable
set search_path = public
as $$
  select d.id, d.file_name, d.page_count, d.status, d.pages_flagged
    from run_documents rd join case_documents d on d.id = rd.document_id
   where rd.run_id = p_run_id
   order by d.uploaded_at, d.file_name;
$$;

create or replace function public.get_run_notes(p_run_id uuid)
returns table (note_id uuid, body text)
language sql
stable
set search_path = public
as $$
  select n.id, n.body
    from run_notes rn join case_notes n on n.id = rn.note_id
   where rn.run_id = p_run_id
   order by n.created_at;
$$;

create or replace function public.get_run_legal_sources(p_run_id uuid)
returns table (legal_source_id uuid, source_type public.legal_source_type, title text, law_number text, law_year int,
               article_number text, ruling_number text, content text, status public.legal_status,
               effective_from date, source_page int)
language sql
stable
set search_path = public
as $$
  select s.id, s.source_type, s.title, s.law_number, s.law_year, s.article_number, s.ruling_number, s.content,
         public.legal_effective_status(s.status, s.effective_from, s.effective_to), s.effective_from, s.source_page
    from run_legal_sources rl join legal_sources s on s.id = rl.legal_source_id
   where rl.run_id = p_run_id
   order by s.law_year, s.law_number, s.article_number;
$$;

-- All chunks of a run's selected files, in reading order (staged summarisation, FR-D1).
create or replace function public.get_run_chunks(p_run_id uuid, p_limit int default 500, p_offset int default 0)
returns table (chunk_id uuid, document_id uuid, file_name text, page_number int, ordinal int, content text, quality public.page_quality)
language sql
stable
set search_path = public
as $$
  select c.id, c.document_id, d.file_name, c.page_number, c.ordinal, c.content, p.quality
    from runs r
    join run_documents rd on rd.run_id = r.id
    join document_chunks c on c.document_id = rd.document_id and c.case_id = r.case_id
    join document_pages p on p.document_id = c.document_id and p.page_number = c.page_number
    join case_documents d on d.id = c.document_id
   where r.id = p_run_id
   order by d.uploaded_at, d.file_name, c.page_number, c.ordinal
   limit least(greatest(p_limit, 1), 2000) offset greatest(p_offset, 0);
$$;

-- Semantic search restricted to the run's selected files.
create or replace function public.match_case_chunks(
  p_run_id uuid, p_query_embedding extensions.vector(1536), p_match_count int default 20)
returns table (chunk_id uuid, document_id uuid, file_name text, page_number int, content text, quality public.page_quality, score double precision)
language sql
stable
set search_path = public, extensions
as $$
  select c.id, c.document_id, d.file_name, c.page_number, c.content, p.quality,
         1 - (c.embedding <=> p_query_embedding)
    from runs r
    join run_documents rd on rd.run_id = r.id
    join document_chunks c on c.document_id = rd.document_id and c.case_id = r.case_id
    join document_pages p on p.document_id = c.document_id and p.page_number = c.page_number
    join case_documents d on d.id = c.document_id
   where r.id = p_run_id and c.embedding is not null
   order by c.embedding <=> p_query_embedding
   limit least(greatest(p_match_count, 1), 200);
$$;

-- Keyword search restricted to the run's selected files (OR semantics, ranked).
create or replace function public.search_case_chunks_text(p_run_id uuid, p_query text, p_match_count int default 20)
returns table (chunk_id uuid, document_id uuid, file_name text, page_number int, content text, quality public.page_quality, score real)
language sql
stable
set search_path = public
as $$
  with q as (select public.arabic_or_tsquery(p_query) as tsq)
  select c.id, c.document_id, d.file_name, c.page_number, c.content, p.quality, ts_rank(c.fts, q.tsq)
    from q, runs r
    join run_documents rd on rd.run_id = r.id
    join document_chunks c on c.document_id = rd.document_id and c.case_id = r.case_id
    join document_pages p on p.document_id = c.document_id and p.page_number = c.page_number
    join case_documents d on d.id = c.document_id
   where r.id = p_run_id and q.tsq is not null and c.fts @@ q.tsq
   order by ts_rank(c.fts, q.tsq) desc
   limit least(greatest(p_match_count, 1), 200);
$$;

-- ---------------------------------------------------------------------
-- 13. Legal retrieval (shared library; D6, D19)
--     Default filter: Egypt, legislation and case law, in force TODAY (stored status
--     + dates). Call once per bucket: 'main', 'not_yet_in_force', 'doctrine'.
--     The `status` returned is the effective one.
-- ---------------------------------------------------------------------
create or replace function public.match_legal_sources(
  p_query_embedding extensions.vector(1536),
  p_bucket          public.candidate_bucket default 'main',
  p_match_count     int default 10)
returns table (legal_source_id uuid, bucket public.candidate_bucket, source_type public.legal_source_type,
               title text, article_number text, ruling_number text, content text,
               status public.legal_status, effective_from date, source_page int, score double precision)
language sql
stable
set search_path = public, extensions
as $$
  with s as (
    select s.*, public.legal_effective_status(s.status, s.effective_from, s.effective_to) as eff
      from legal_sources s
     where s.is_searchable and s.jurisdiction = 'EG' and s.embedding is not null)
  select s.id, p_bucket, s.source_type, s.title, s.article_number, s.ruling_number, s.content,
         s.eff, s.effective_from, s.source_page, 1 - (s.embedding <=> p_query_embedding)
    from s
   where (p_bucket = 'main'             and s.source_type in ('legislation','case_law') and s.eff = 'in_force')
      or (p_bucket = 'not_yet_in_force' and s.source_type in ('legislation','case_law') and s.eff = 'not_yet_in_force')
      or (p_bucket = 'doctrine'         and s.source_type = 'doctrine')
   order by s.embedding <=> p_query_embedding
   limit least(greatest(p_match_count, 1), 50);
$$;

-- Keyword counterpart (fallback when the embedding misses an exact legal term).
create or replace function public.search_legal_sources_text(
  p_query       text,
  p_bucket      public.candidate_bucket default 'main',
  p_match_count int default 10)
returns table (legal_source_id uuid, bucket public.candidate_bucket, source_type public.legal_source_type,
               title text, article_number text, ruling_number text, content text,
               status public.legal_status, effective_from date, source_page int, score real)
language sql
stable
set search_path = public
as $$
  with q as (select public.arabic_or_tsquery(p_query) as tsq),
  s as (
    select s.*, public.legal_effective_status(s.status, s.effective_from, s.effective_to) as eff
      from legal_sources s, q
     where s.is_searchable and s.jurisdiction = 'EG' and q.tsq is not null and s.fts @@ q.tsq)
  select s.id, p_bucket, s.source_type, s.title, s.article_number, s.ruling_number, s.content,
         s.eff, s.effective_from, s.source_page, ts_rank(s.fts, q.tsq)
    from s, q
   where (p_bucket = 'main'             and s.source_type in ('legislation','case_law') and s.eff = 'in_force')
      or (p_bucket = 'not_yet_in_force' and s.source_type in ('legislation','case_law') and s.eff = 'not_yet_in_force')
      or (p_bucket = 'doctrine'         and s.source_type = 'doctrine')
   order by ts_rank(s.fts, q.tsq) desc
   limit least(greatest(p_match_count, 1), 50);
$$;

-- Exact article lookup (FR-G1, FR-G8). Also the check that an article number exists
-- before it is shown anywhere. Digits and teh-marbuta forms are normalised.
create or replace function public.find_legal_article(p_law_number text, p_law_year int, p_article text)
returns table (legal_source_id uuid, title text, article_number text, content text,
               status public.legal_status, effective_from date, source_page int)
language sql
stable
set search_path = public
as $$
  select s.id, s.title, s.article_number, s.content,
         public.legal_effective_status(s.status, s.effective_from, s.effective_to), s.effective_from, s.source_page
    from legal_sources s
   where s.is_searchable and s.jurisdiction = 'EG'
     and s.law_number = p_law_number and s.law_year = p_law_year
     and public.normalize_arabic(s.article_number) = public.normalize_arabic(p_article);
$$;

-- ---------------------------------------------------------------------
-- 14. Views for the browser
-- ---------------------------------------------------------------------
-- Run history with the exact file list (FR-C6, FR-E7, FR-H4, FR-K2). security_invoker:
-- the caller's RLS applies, so a user only ever sees their own runs.
create view public.run_history with (security_invoker = true) as
select r.id as run_id, r.case_id, r.task_type, r.status, r.progress, r.attempt, r.parent_run_id, r.params,
       r.model_id, r.prompt_version, r.created_at, r.started_at, r.finished_at, r.duration_ms,
       r.cost_estimate_usd, r.error_code, r.error_message,
       coalesce((select jsonb_agg(jsonb_build_object('document_id', d.id, 'file_name', d.file_name) order by d.file_name)
                   from public.run_documents rd join public.case_documents d on d.id = rd.document_id
                  where rd.run_id = r.id), '[]'::jsonb) as documents,
       (select count(*) from public.run_notes n where n.run_id = r.id)::int         as note_count,
       (select count(*) from public.run_legal_sources l where l.run_id = r.id)::int as legal_source_count
  from public.runs r;

-- ---------------------------------------------------------------------
-- 15. Row-level security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
create policy profiles_select_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array[
    'cases','case_documents','document_pages','document_chunks','runs','run_results','case_events','case_notes',
    'run_documents','run_notes','run_legal_sources','run_legal_candidates','case_summaries',
    'summary_claims','analysis_items','chat_messages','citations','audit_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (owner_id = (select auth.uid()))',
                   t || '_select_own', t);
  end loop;
end $$;

-- Narrow writes that the browser may perform directly.
create policy cases_insert_own on public.cases for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy cases_update_own on public.cases for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy case_notes_insert_own on public.case_notes for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy case_notes_update_own on public.case_notes for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy case_events_update_own on public.case_events for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy summary_claims_update_own on public.summary_claims for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy case_summaries_update_own on public.case_summaries for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy run_legal_candidates_update_own on public.run_legal_candidates for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Shared legal library: readable by any signed-in user, never writable by them.
alter table public.legal_sources enable row level security;
create policy legal_sources_select on public.legal_sources for select to authenticated using (is_searchable);
alter table public.legal_source_files enable row level security;
create policy legal_source_files_select on public.legal_source_files for select to authenticated using (treatment = 'index');

-- ---------------------------------------------------------------------
-- 16. Privileges (column-level, so RLS policies cannot be widened by accident)
-- ---------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Objects created later in this schema should not be open to the browser roles either.
-- (PostgreSQL grants EXECUTE on new functions to PUBLIC by default and a schema-level
-- ALTER DEFAULT PRIVILEGES cannot remove that: every NEW function added after this
-- script must be followed by "revoke execute on function ... from public, anon, authenticated"
-- and "grant execute ... to service_role" - or simply re-run the DO block at the end of
-- this section, which is idempotent.)
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

grant select on
  public.profiles, public.cases, public.case_documents, public.document_pages, public.runs, public.run_results,
  public.case_events, public.case_notes, public.run_documents, public.run_notes, public.run_legal_sources,
  public.run_legal_candidates, public.case_summaries, public.summary_claims, public.analysis_items,
  public.chat_messages, public.citations, public.run_history
  to authenticated;

-- Chunks and legal sources: never expose embeddings or search vectors to the browser.
grant select (id, document_id, case_id, owner_id, page_number, ordinal, content, token_count, created_at)
  on public.document_chunks to authenticated;
grant select (id, file_id, chunk_key, source_type, jurisdiction, title, law_number, law_year, article_number,
              ruling_number, judicial_year, ruling_date, court, heading, principle_text, content, status,
              effective_from, effective_to, source_page, is_searchable)
  on public.legal_sources to authenticated;
grant select (id, file_name, title, source_type, jurisdiction, law_number, law_year, version_label, status,
              effective_from, effective_to, status_note, language, treatment)
  on public.legal_source_files to authenticated;

grant update (full_name, preferred_language) on public.profiles to authenticated;
grant insert (title, case_number, court, description) on public.cases to authenticated;
grant update (title, case_number, court, description, status) on public.cases to authenticated;
grant insert (case_id, document_id, event_id, body) on public.case_notes to authenticated;
grant update (body, deleted_at) on public.case_notes to authenticated;      -- soft delete, never a hard delete
grant update (review_status) on public.case_events to authenticated;
grant update (edited_text, review_status) on public.summary_claims to authenticated;
grant update (edited_overview) on public.case_summaries to authenticated;
grant update (accepted) on public.run_legal_candidates to authenticated;

-- Functions: service_role only, decided in one place so a new function cannot be forgotten.
-- (Trigger functions need no grant; they are not callable as functions.)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
-- Pure helpers the browser may use too.
grant execute on function public.normalize_arabic(text) to authenticated;
grant execute on function public.legal_effective_status(public.legal_status, date, date, date) to authenticated;

-- ---------------------------------------------------------------------
-- 17. Realtime and storage
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.runs, public.case_documents;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('case-documents', 'case-documents', false, 52428800, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public)
values ('legal-corpus', 'legal-corpus', false)
on conflict (id) do update set public = false;

-- Path: {owner_id}/{case_id}/{document_id}/{file}. Users may read inside their own
-- folder, and write only into a case folder that really is theirs (large files go
-- straight from the browser: a Vercel function cannot take a 50 MB body). Bucket
-- limits cap size and type; Express creates the case_documents row and validates it.
-- Deleting and overwriting is done by Express (service_role). 'legal-corpus' has no
-- user policies.
create policy case_documents_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'case-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy case_documents_storage_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'case-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.cases c
                 where c.id::text = (storage.foldername(name))[2] and c.owner_id = (select auth.uid())));
