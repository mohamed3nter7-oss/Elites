# Mashoora.ai — Workflows Node-by-Node Specification (WF-00 to WF-07)

Version 1.0 · 3 December 2026 · Aligned with Schema v1.2, Migrations 0002 & 0003, Integration Map v1.0, Sub-Workflows v1.0

**Global Settings for WF-01, WF-02A, WF-02B, WF-03, WF-04, WF-05:**
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`
- **Save Successful Executions:** `ON` during defense demo (fictional data only); switch to `OFF` after defense.

---

## WF-00: Corpus Ingestion (Manual, One File Per Run)

**Objective:** Ingest one verified file from `legal_source_files` (`treatment = 'index'`, `status <> 'unknown'`) via SW-05 OCR → split by article/ruling → embed via SW-04 → upsert into `legal_sources`.

### Flow
`Manual Trigger` → `Edit Fields: Target File ID` → `Postgres: Load File Metadata & Set Processing` → `HTTP Request: Create Signed URL (legal-corpus)` → `Loop Over Items (10-page batches)` → `Execute Sub-workflow: SW-05 OCR Batch` → `Aggregate: All Pages` → `Code: Split by Article / Ruling` → `Loop Over Items (50 chunks)` → `Execute Sub-workflow: SW-04 Embed` → `Postgres: Upsert legal_sources` → `Postgres: Mark File Indexed`

### Key Node Settings
1. **Edit Fields (Set):** `file_id` (UUID from `legal_source_files`), `batch_size` (`10`).
2. **Postgres: Load File Metadata & Set Processing:**
   ```sql
   UPDATE public.legal_source_files
      SET ingestion_status = 'processing'
    WHERE id = $1::uuid AND treatment = 'index' AND status <> 'unknown'
   RETURNING *;
   ```
3. **HTTP Request: Create Signed URL:** `POST {{ $env.SUPABASE_URL }}/storage/v1/object/sign/legal-corpus/{{ $json.storage_path }}` with `Mashoora Supabase API` (`service_role`), body `{ "expiresIn": 600 }`.
4. **SW-05 OCR Batch:** Loops in 10-page ranges until `pages.length < batch_size` (or `end_page >= page_count`).
5. **Code: Split by Article / Ruling** *(JS — justified for Arabic regex splitting)*:
   - For `source_type === 'legislation'`: split on `/(?=^|\n)\s*مادة\s*\(?\s*([٠-٩0-9]+(?:\s*مكرر(?:اً|ا)?(?:\s*[أ-ي])?)?)\s*\)?/gm`, producing `{ chunk_key: 'EG-' + law_number + '-' + law_year + ':art:' + article_number, article_number, content, source_page }`.
   - For `case_law` / `doctrine`: split by ruling heading or `<= 800`-token section with `chunk_key: file_id + ':p' + page + ':' + idx`.
6. **SW-04 Embed** → **Postgres: Upsert `legal_sources`:**
   ```sql
   INSERT INTO public.legal_sources
     (file_id, chunk_key, source_type, title, article_number, ruling_number, heading, content, embedding, source_page)
   VALUES
     ($1::uuid, $2, $3::public.legal_source_type, $4, $5, $6, $7, $8, $9::extensions.vector(1536), $10::int)
   ON CONFLICT (file_id, chunk_key) DO UPDATE
     SET content = EXCLUDED.content,
         embedding = EXCLUDED.embedding,
         source_page = EXCLUDED.source_page;
   ```
   *(Database trigger `legal_sources_before_insert` automatically inherits `jurisdiction`, `law_number`, `law_year`, `status`, `effective_from`, `effective_to` and blocks excluded/unknown files.)*
7. **Postgres: Mark File Indexed:** `UPDATE public.legal_source_files SET ingestion_status = 'indexed' WHERE id = $1::uuid;`

**Testing:** Seed 10 Penal Code articles, run WF-00, then call `SELECT * FROM public.find_legal_article('58', 1937, '230');` to verify exact match.

---

## WF-01: Document Ingestion (Single Batch Per Execution, OCR All Pages)

**Objective:** Process 10 pages per execution via SW-05 OCR, chunk on paragraph boundaries (never crossing a page), embed via SW-04, upsert pages & chunks, then self-chain `/wf-01-ingest` for the next batch or call `finalize_document`.

### Flow
`Webhook (/wf-01-ingest)` → `IF: Valid UUID?` → `Postgres: Load Document` → `IF: Batch 1 (pending/failed) or Continuation (processing)?` → (`Postgres: start_document` OR `Postgres: touch_document_heartbeat`) → `HTTP Request: Signed URL (case-documents)` → `Execute Sub-workflow: SW-05 OCR Batch` → `Split Out: pages` → `Postgres: Upsert document_pages` → `Code: Chunk Pages (<=800 tokens, per page)` → `Execute Sub-workflow: SW-04 Embed` → `Postgres: Upsert document_chunks` → `IF: More Pages Remain?` → *(True)* `HTTP Request: Self-Call /wf-01-ingest` / *(False)* `Postgres: finalize_document`

### Key Node Settings
1. **Webhook:** Path `wf-01-ingest`, Method `POST`, Auth `Header Auth (Mashoora Webhook Secret)`, Respond `Immediately`.
   - Expected input: `{ "document_id": "<uuid>", "next_page": 1 }`.
2. **Edit Fields: Normalize Batch Window**
   - `document_id`: `{{ $json.body.document_id }}`
   - `batch_size`: `10`
   - `start_page`: `{{ Number($json.body.next_page ?? 1) }}`
   - `end_page`: `{{ Number($json.body.next_page ?? 1) + 9 }}`
3. **Postgres: Load Document:** `SELECT * FROM public.case_documents WHERE id = $1::uuid AND deleted_at IS NULL;`
4. **IF: First Batch or Retry?** (`{{ ['pending', 'failed'].includes($json.status) }}`)
   - **True → Postgres: `start_document`:**
     ```sql
     SELECT * FROM public.start_document($1::uuid, NULL, $2::text);
     ```
     Params: `{{ [$json.id, $execution.id] }}`
     *(If retrying a partially completed file, compute `start_page` from `pages_done + 1` or query missing page numbers so finished pages are skipped.)*
   - **False (status = `processing`) → Postgres: `touch_document_heartbeat`:**
     ```sql
     SELECT * FROM public.touch_document_heartbeat($1::uuid, $2::text, NULL);
     ```
     Params: `{{ [$json.id, $execution.id] }}`
5. **HTTP Request: Signed URL:** `POST {{ $env.SUPABASE_URL }}/storage/v1/object/sign/case-documents/{{ $json.storage_path }}`, body `{ "expiresIn": 300 }`.
6. **Execute Sub-workflow: SW-05 OCR Batch**
   - Inputs: `signed_url`, `start_page`, `end_page`, `mime_type`.
7. **Split Out (`pages`) → Postgres: Upsert `document_pages`:**
   ```sql
   INSERT INTO public.document_pages
     (document_id, case_id, owner_id, page_number, status, text, extraction_method, ocr_confidence, quality, quality_notes)
   VALUES
     ($1::uuid, $2::uuid, $3::uuid, $4::int, 'ready', $5, 'ocr', $6::numeric, $7::public.page_quality, $8)
   ON CONFLICT (document_id, page_number) DO UPDATE
     SET text = EXCLUDED.text, status = 'ready', ocr_confidence = EXCLUDED.ocr_confidence,
         quality = EXCLUDED.quality, quality_notes = EXCLUDED.quality_notes;
   ```
   *(Statement trigger automatically updates `case_documents.pages_done` and `pages_flagged` → fires Supabase Realtime!)*
8. **Code: Chunk Pages** *(JS — justified: splits each page independently on `\n\n` into `<= 2800`-char / ~800-token chunks with `ordinal = 0, 1, ...`, never crossing a page boundary)*.
9. **Execute Sub-workflow: SW-04 Embed** (passes `texts[]` for the batch's chunks) → **Postgres: Upsert `document_chunks`:**
   ```sql
   INSERT INTO public.document_chunks
     (document_id, case_id, owner_id, page_number, ordinal, content, embedding, token_count)
   VALUES
     ($1::uuid, $2::uuid, $3::uuid, $4::int, $5::int, $6, $7::extensions.vector(1536), $8::int)
   ON CONFLICT (document_id, page_number, ordinal) DO UPDATE
     SET content = EXCLUDED.content, embedding = EXCLUDED.embedding, token_count = EXCLUDED.token_count;
   ```
10. **IF: More Pages Remain?**
    - Condition: `{{ $json.returned_pages_count === 10 && ($json.total_pages_in_file === null || $json.end_page < $json.total_pages_in_file) }}`
    - **True → HTTP Request: Self-Call `/wf-01-ingest`:** POST to `{{ $env.N8N_WEBHOOK_BASE_URL }}/wf-01-ingest` with `Mashoora Webhook Secret` and body `{ "document_id": "{{ $json.document_id }}", "next_page": {{ $json.end_page + 1 }} }`.
    - **False → Postgres: `finalize_document`:**
      - First update `page_count` if it was `NULL`, then call `SELECT public.finalize_document($1::uuid);`.

**Testing:** Upload a 3-page and a 25-page PDF via Express. Confirm 3 separate chained executions run for the 25-page file, Realtime updates `pages_done` live, and retrying creates zero duplicate pages/chunks.

---

## WF-02A: Summary & Facts Extraction

**Objective:** Generate versioned case summary and structured claims (`overview`, `facts`, `parties`, `charges`, `dates`, `places`, `amounts`) from frozen run chunks with validated citations.

### Flow
`Webhook (/wf-02a-summary)` → `Execute Sub-workflow: SW-01 Bootstrap` → `IF: started?` → `Code: Group Chunks into ~20-Page Batches` → `Loop Over Items` → (`Execute Sub-workflow: SW-02 Model Call [summary_map]` + `Postgres: set_run_progress`) → `Aggregate: Partial Maps` → `Execute Sub-workflow: SW-02 Model Call [summary_merge]` → `Postgres: Insert case_summaries` → `Split Out: claims` → `Postgres: Insert summary_claims (RETURNING id)` → `Execute Sub-workflow: SW-03 Citations` → `Postgres: complete_run`

### Key Node Settings
1. **Webhook:** Path `wf-02a-summary`, Header Auth, Respond `Immediately`.
2. **SW-01 Bootstrap:** `run_id = {{ $json.body.run_id }}`, `execution_id = {{ $execution.id }}`, `model_id = 'gpt-4o-mini'`, `prompt_version = 'wf02a-v1'`, `schema_version = '1.0'`, `load_chunks = true`, `load_notes = false`, `load_legal = false`.
3. **IF: started?** (`{{ $json.started === true }}`). False → stop quietly.
4. **Map Stage (batches of ~20 pages):** Format each chunk in the prompt as `[CHUNK_ID: <uuid> | PAGE: <n>]\n<content>`. Call **SW-02 (`summary_map`)**. After each batch call `SELECT public.set_run_progress($1::uuid, $2::int);`.
5. **Merge Stage:** Call **SW-02 (`summary_merge`)** on the aggregated partial maps. Output returns `{ overview, claims: [{ section, ordinal, claim_text, data, citations: [{ document_id, chunk_id, excerpt }] }] }`.
   - Enforce allowed party roles in `Structured Output Parser` enum: `accused`, `victim`, `witness`, `arresting_officer`, `prosecutor`, `other` (matches `summary_claims_party_role` DB constraint).
6. **Postgres: Insert `case_summaries`:** `INSERT INTO public.case_summaries (case_id, owner_id, run_id, overview) VALUES ($1,$2,$3,$4) RETURNING id;`
7. **Split Out (`claims`) → Postgres: Insert `summary_claims`:** Insert each claim with `summary_id`, `case_id`, `owner_id`, `section`, `ordinal`, `claim_text`, `data` (`RETURNING id`).
8. **SW-03 Citations:** Pass `target_type = 'summary_claim'` and `items = [{ target_id, citations }]`.
9. **Postgres: `complete_run`:** `SELECT * FROM public.complete_run($1::uuid, $2::jsonb, $3::int, $4::int, $5::numeric);`

---

## WF-02B: Chronological Timeline

**Objective:** Extract criminal case events, normalize Arabic dates, mark conflicting accounts side-by-side (`conflict_group`), link `detention_renewal` → `detention_order` (`parent_event_id`), and validate citations.

### Flow
`Webhook (/wf-02b-timeline)` → `Execute Sub-workflow: SW-01 Bootstrap` → `IF: started?` → `Loop Over Items (~20-Page Batches)` → (`SW-02 [timeline_map]` + `set_run_progress`) → `Aggregate` → `SW-02 [timeline_merge]` → `Code: Normalize Arabic Dates & Assign UUIDs/Conflict Groups` → `Split Out: events` → `Postgres: Insert case_events` → `SW-03 Citations` → `Postgres: complete_run`

### Key Node Settings
1. **Webhook:** Path `wf-02b-timeline`, Header Auth, Respond `Immediately`.
2. **SW-01 Bootstrap:** Same as WF-02A (`prompt_version = 'wf02b-v1'`, `load_chunks = true`).
3. **SW-02 (`timeline_merge`):** Returns `events[]` with `temp_id`, `parent_temp_id` (for `detention_renewal`), `event_type` (DB enum), `title`, `description`, `date_text`, `date_start`, `date_end`, `date_precision`, `detention_days`, `conflict_key`, `citations[]`.
4. **Code: Normalize Arabic Dates & Assign UUIDs** *(JS — justified: converts Arabic-Indic digits `٠-٩` & Arabic month names `يناير..ديسمبر` to ISO `YYYY-MM-DD`, sets `review_flags: ['ambiguous_date']` if unparseable, generates real UUIDs upfront so `parent_event_id` and `conflict_group` UUIDs resolve cleanly before insert)*.
5. **Split Out → Postgres: Insert `case_events`** (insert parent `detention_order` rows before child `detention_renewal` rows by sorting `parent_event_id IS NULL` first).
6. **SW-03 Citations** (`target_type = 'event'`) → **Postgres: `complete_run`**.

---

## WF-03: Legal Retrieval (Deterministic — NO Generative LLM, Uses `Supabase Vector Store`)

**Objective:** Retrieve candidate Egyptian legal provisions across 3 buckets (`main`, `not_yet_in_force`, `doctrine`) using **Supabase Vector Store** + Postgres keyword search + RRF + exact article lookup (`find_legal_article`).

### Flow
`Webhook (/wf-03-retrieve)` → `SW-01 Bootstrap` → `IF: started?` → `Postgres: Load Query Facts (Summary Claims or Chunks)` → `Split Out: 3 Buckets (main, not_yet_in_force, doctrine)` →
- **Branch A (Semantic):** `Supabase Vector Store (Get Many)` + `Embeddings OpenAI`
- **Branch B (Keyword):** `Postgres: search_legal_sources_text`
- **Branch C (Exact Article Lookup):** `Postgres: find_legal_article` (for any article numbers extracted from summary charges)
→ `Merge` → `Code: Reciprocal Rank Fusion (RRF) Top-10 Per Bucket` → `Split Out` → `Postgres: Insert run_legal_candidates` → `Postgres: complete_run`

### Key Node Settings
1. **Webhook:** Path `wf-03-retrieve`, Header Auth, Respond `Immediately`.
2. **SW-01 Bootstrap:** `model_id = 'text-embedding-3-small'`, `load_chunks = false` (set `true` only if `params.summary_id` is empty).
3. **Postgres: Load Query Facts:** If `run.params.summary_id` exists, load `charges` and `facts` from `summary_claims`; otherwise load first chunks via `get_run_chunks`. Combine into `query_text` via `Edit Fields`.
4. **Supabase Vector Store (Built-in Node — Semantic Branch):**
   - Credential: `Mashoora Supabase API`
   - Operation Mode: `Get Many`
   - Table Name: `legal_sources`
   - Prompt: `{{ $json.query_text }}`
   - Limit: `15`
   - **Options → Query Name:** `match_legal_sources_n8n` *(from Migration 0003)*
   - **Options → Metadata Filter:** Name: `bucket`, Value: `{{ $json.bucket }}` (`main`, `not_yet_in_force`, or `doctrine`)
   - Attached Sub-node: **Embeddings OpenAI** (`Mashoora OpenAI`, Model: `text-embedding-3-small`, Dimensions: `1536`).
5. **Postgres: Keyword Branch:**
   ```sql
   SELECT * FROM public.search_legal_sources_text($1::text, $2::public.candidate_bucket, 15);
   ```
6. **Code: RRF Merge** *(JS — justified: computes `score = 1/(60+rank_vec) + 1/(60+rank_fts)`, boosts exact `find_legal_article` hits to rank 1, deduplicates by `legal_source_id`, caps at top 10 per bucket)*.
7. **Split Out → Postgres: Insert `run_legal_candidates`** (`run_id, case_id, owner_id, legal_source_id, bucket, rank, score`) → **Postgres: `complete_run`**.

---

## WF-04: On-Demand Criminal Defense Analysis

**Objective:** Produce the 7 structured criminal-defense analysis sections (`facts_summary`, `parties`, `charges`, `contradictions`, `defense_points`, `missing_evidence`, `follow_up_questions`) grounded strictly in selected chunks, accepted legal sources, and ticked notes.

### Flow
`Webhook (/wf-04-analyze)` → `SW-01 Bootstrap (chunks + notes + legal)` → `IF: started?` → `Edit Fields: Build Analysis Context` → `SW-02 Model Call [analysis]` → `Split Out: items` → `Postgres: Insert analysis_items (RETURNING id)` → `SW-03 Citations` → `Postgres: complete_run`

### Key Node Settings
1. **Webhook:** Path `wf-04-analyze`, Header Auth, Respond `Immediately`.
2. **SW-01 Bootstrap:** `model_id = 'gpt-4o'` (strongest affordable), `prompt_version = 'wf04-v1'`, `load_chunks = true`, `load_notes = true`, `load_legal = true`.
3. **Edit Fields:** Formats context clearly into 3 labelled blocks:
   - `[CASE CHUNKS]` (tagged with `chunk_id` + `document_id`)
   - `[ACCEPTED LEGAL SOURCES]` (tagged with `legal_source_id` — model must cite by ID only, never invent article text)
   - `[LAWYER NOTES]` (tagged with `note_id`)
4. **SW-02 (`analysis`):** Enforces 7 `analysis_section` values and `basis` (`explicit` | `inference`) per point, with `citations[]` supporting `kind: 'document' | 'legal_source' | 'note'`.
5. **Split Out → Postgres: Insert `analysis_items`** → **SW-03 Citations (`target_type = 'analysis_item'`)** → **Postgres: `complete_run`**.

---

## WF-05: Ask the Case (Sole AI Agent Workflow — Uses `Supabase Vector Store` Tool)

**Objective:** Answer a lawyer's question over the run's frozen files (and optionally accepted legal sources) using n8n's built-in **AI Agent** node with strictly read-only, run-scoped tools.

### Flow
`Webhook (/wf-05-ask)` → `SW-01 Bootstrap (notes + legal)` → `IF: started?` → `AI Agent` (with `OpenAI Chat Model` + `Structured Output Parser` + `Supabase Vector Store Tool` + `Postgres Keyword Search Tool`) → `Postgres: Insert chat_messages (assistant, RETURNING id)` → `IF: not_found === false` → `SW-03 Citations` → `Postgres: complete_run`

### Key Node Settings
1. **Webhook:** Path `wf-05-ask`, Header Auth, Respond `Immediately`.
2. **SW-01 Bootstrap:** `model_id = 'gpt-4o-mini'`, `prompt_version = 'wf05-v1'`, `load_chunks = false`, `load_notes = true`, `load_legal = true`.
3. **AI Agent** (Built-in Node)
   - Prompt (User): `{{ $('SW-01 Bootstrap').first().json.run.params.question }}`
   - System Message: Instructs the agent in Arabic to ALWAYS search via its tools, answer ONLY from returned passages, copy `chunk_id`, `document_id`, and exact verbatim `excerpt`, or return `{ "not_found": true, "answer": "غير موجود في الملفات المحددة.", "citations": [] }`.
   - Require Specific Output Format: `ON` → attach **Structured Output Parser** (`{ not_found: boolean, answer: string, citations: [...] }`).
   - Attached **OpenAI Chat Model:** `gpt-4o-mini`, Temperature `0.1`, Retry On Fail `ON`.
   - **Tool 1 — Supabase Vector Store** (Built-in Node):
     - Operation Mode: `Retrieve Documents (As Tool for AI Agent)`
     - Name: `search_case_documents_semantic`
     - Description: `Search the selected case files by meaning. Always use this tool to find relevant passages and their chunk_id/document_id.`
     - Table Name: `document_chunks`
     - Limit: `12`
     - **Options → Query Name:** `match_case_chunks_n8n` *(from Migration 0003)*
     - **Options → Metadata Filter:** Name: `run_id`, Value: `{{ $('SW-01 Bootstrap').first().json.run.id }}` *(hard-bound to the run; the agent cannot alter it!)*
     - Attached Sub-node: **Embeddings OpenAI** (`text-embedding-3-small`, `1536`).
   - **Tool 2 — Postgres Tool** (or `Code Tool` calling Postgres):
     - Name: `search_case_documents_keyword`
     - Description: `Exact Arabic keyword search inside the selected case files for names, numbers, or dates.`
     - Query: `SELECT * FROM public.search_case_chunks_text('{{ $('SW-01 Bootstrap').first().json.run.id }}'::uuid, $fromAI('query', 'Arabic keywords to search'), 10);`
4. **Postgres: Insert `chat_messages`:** Inserts `role = 'assistant'`, `content = $json.output.answer`, `not_found = $json.output.not_found` (`RETURNING id`).
5. **IF: `not_found === false`:** Call **SW-03 Citations (`target_type = 'chat_message'`)**.
6. **Postgres: `complete_run`**.

---

## WF-06: Global Error Handling & Backoff Retry

**Objective:** Catch unhandled failures from WF-01..WF-05, resolve the run or document by `n8n_execution_id`, ignore already-finished runs, record a safe message, and schedule backoff retries (30 / 60 / 120s).

### Flow
`Error Trigger` → `Postgres: find_execution_target` → `IF: Active Target Found?` → `Edit Fields: Classify Error (temporary vs permanent)` → `IF: target_type === 'run'?`
- **Run branch:** `Postgres: fail_run` → `IF: will_retry === true?` → `Wait (retry_after_seconds)` → `Switch: task_type` → `HTTP Request: Re-call Origin Webhook`
- **Document branch:** `Postgres: fail_document`

### Key Node Settings
1. **Error Trigger:** Built-in node (fires ONLY on real webhook executions, NOT editor "Test" button).
2. **Postgres: `find_execution_target`:**
   ```sql
   SELECT * FROM public.find_execution_target($1::text);
   ```
   Param: `{{ [$json.execution.id] }}`
   *(Automatically ignores `succeeded`/`canceled` runs and `ready`/`needs_review` documents.)*
3. **IF: Active Target Found?** (`{{ $json.target_id }}` `is not empty`). False → stop quietly.
4. **Edit Fields: Classify Error**
   - `raw_msg`: `{{ $('Error Trigger').first().json.execution.error.message ?? '' }}`
   - `error_kind`: `{{ /429|timeout|ETIMEDOUT|ECONNRESET|502|503|504|rate limit/i.test($json.raw_msg) ? 'temporary' : 'permanent' }}`
   - `safe_message`: `{{ $json.error_kind === 'temporary' ? 'Temporary service error. Retrying automatically.' : 'Processing failed. Please check the input or retry.' }}` *(Never copies case text — FR-L2.)*
5. **Run Branch:**
   - `SELECT public.fail_run($1::uuid, $2::text, $3::text, $4::public.error_kind, 3);`
   - If `will_retry === true`: **Wait** node (`Amount: {{ $json.retry_after_seconds }}`, Unit: `Seconds`) → **Switch** on `task_type` (`summary`→`/wf-02a-summary`, `timeline`→`/wf-02b-timeline`, `retrieval`→`/wf-03-retrieve`, `analysis`→`/wf-04-analyze`, `ask`→`/wf-05-ask`) → **HTTP Request** POST with `Mashoora Webhook Secret` and `{ "run_id": "{{ $json.target_id }}" }`.
6. **Document Branch:**
   - `SELECT public.fail_document($1::uuid, $2::text, $3::public.error_kind);`

**Testing:** Trigger WF-02A via webhook with a temporarily invalid OpenAI key; confirm WF-06 fires, sets `runs.status = 'failed'`, logs no case text, and does not touch already-`succeeded` runs.

---

## WF-07: Watchdog (Stale Runs & Documents)

**Objective:** Prevent any run or document from staying stuck on "Queued", "Running", "Pending", or "Processing" if n8n crashes before reaching WF-06.

### Flow
`Schedule Trigger (Every 5 Minutes)` → `Postgres: fail_stale_runs` → `Postgres: fail_stale_documents`

### Key Node Settings
1. **Schedule Trigger:** Trigger Interval: `Minutes`, Minutes Between Triggers: `5`.
2. **Postgres: `fail_stale_runs`:** `SELECT * FROM public.fail_stale_runs(30, 10);` *(fails `running` > 30 min and `queued` > 10 min)*.
3. **Postgres: `fail_stale_documents`:** `SELECT * FROM public.fail_stale_documents(15, 10);` *(fails `processing` > 15 min and `pending` > 10 min)*.

**Testing:** Manually insert a `queued` test run with `created_at = now() - interval '15 minutes'`, execute WF-07, and confirm the run flips to `failed` with `error_code = 'stale_queued_run'`.
