# Mashoora.ai — Workflow & Web Integration Map

Version 1.0 · 3 December 2026 · Aligned with Schema v1.2, Migration 0002, Migration 0003, Architecture v1.1

## 1. Compatibility Rule (Important Architecture Note)

**Built-in `Supabase Vector Store` node vs. Schema v1.2:**
- **Retrieval (WF-03, WF-05):** Uses n8n's built-in **Supabase Vector Store** node (`Get Many` and `Retrieve Documents (As Tool for AI Agent)`) backed by Migration 0003's adapter RPCs (`match_case_chunks_n8n` and `match_legal_sources_n8n`) and attached **Embeddings OpenAI (`text-embedding-3-small`)**. This keeps `run_documents` isolation and `candidate_bucket` rules 100% intact.
- **Insertion (WF-00, WF-01):** n8n's `Supabase Vector Store (Insert Documents)` mode only inserts 3 columns (`content, metadata, embedding`) with no composite `ON CONFLICT` upsert. Because `document_chunks` and `legal_sources` enforce `NOT NULL` relational FKs (`document_id, case_id, owner_id, page_number, ordinal`) and idempotent upserts (`unique (document_id, page_number, ordinal)`), **WF-00 and WF-01 generate vectors via SW-04 (OpenAI Embeddings) and write rows with the built-in `Postgres` node** (`INSERT ... ON CONFLICT DO UPDATE`).
- **Database RPCs & Queries:** Use the built-in **Postgres** node (connected to Supabase's **Transaction Pooler** with `service_role` / `postgres` DB credentials) instead of raw HTTP Request nodes wherever calling SQL functions (`SELECT * FROM public.<fn>(...)`). This eliminates manual PostgREST header boilerplate and returns native n8n JSON items.

## 2. Shared n8n Credentials Inventory

Configure these once in n8n Cloud (never hardcode in workflow JSON):

| Credential Name | n8n Credential Type | Used By |
|---|---|---|
| `Mashoora Webhook Secret` | Header Auth (`X-Mashoora-Secret`) | All Webhook triggers (WF-01..WF-05) & internal self-calls (WF-01, WF-06) |
| `Mashoora Supabase Postgres` | Postgres (Supabase Pooler, SSL enabled) | All workflows (RPC calls, upserts, reads) |
| `Mashoora Supabase API` | Supabase API (`SUPABASE_URL` + `service_role` key) | `Supabase Vector Store` (WF-03, WF-05) & Storage signed URLs (WF-01, WF-00) |
| `Mashoora OpenAI` | OpenAI API (Prepaid tier) | `Embeddings OpenAI`, `OpenAI Chat Model`, SW-04 |
| `Mashoora OCR Provider` | Header Auth (filled when O6 is locked) | SW-05 |

## 3. Web App (C-01) ↔ Express API (C-02) Contract

All Express endpoints require `Authorization: Bearer <supabase_user_jwt>`. Express extracts `owner_id` from the verified JWT — never from the request body.

| Endpoint | Method | Request Body / Query | Express Actions | Response |
|---|---|---|---|---|
| `/api/documents` | `POST` | `{ case_id, document_id, file_name, storage_path, mime_type, size_bytes, sha256? }` | Verifies path prefix `{owner_id}/{case_id}/{document_id}/`, type, size, case ownership → inserts `case_documents` (`status='pending'`) → calls n8n `/wf-01-ingest` | `202 { document_id, status: "pending" }` |
| `/api/documents/:id/retry` | `POST` | *(none)* | Verifies ownership & `status='failed'` → calls n8n `/wf-01-ingest` | `202 { document_id }` |
| `/api/documents/:id/signed-url` | `GET` | *(none)* | Verifies ownership → creates 5-min Supabase Storage signed URL | `200 { signed_url, expires_in: 300 }` |
| `/api/runs` | `POST` | `{ case_id, task_type, document_ids[], note_ids[], legal_source_ids[], params{}, idempotency_key?, parent_run_id? }` | Calls `create_run(...)` RPC. If `task_type === 'ask'`, inserts `chat_messages` (`role='user'`). Dispatches to task webhook. On n8n error, calls `fail_run(..., 'temporary')`. | `202 { run_id, status: "queued" }` |
| `/api/runs/:id/retry` | `POST` | *(none)* | Verifies ownership & `status='failed'` → re-dispatches `{ run_id }` to task webhook | `202 { run_id }` |
| `/api/runs/:id/cancel` | `POST` | *(none)* | Calls `cancel_run(run_id, owner_id)` | `200 { run_id, status: "canceled" }` |
| `/api/legal/article` | `GET` | `?law_number=58&law_year=1937&article=230` | Calls `find_legal_article(law_number, law_year, article)` | `200 { found: true/false, article? }` |

**Web App (C-01) ↔ Supabase Direct (under RLS):**
- **Realtime subscriptions:** `public.runs` (filtered by `case_id`) and `public.case_documents` (filtered by `case_id`).
- **Direct Storage upload:** Uploads to bucket `case-documents` at `{owner_id}/{case_id}/{document_id}/{file_name}` before calling `POST /api/documents`.
- **Direct reads:** Explicit column lists on `document_chunks`, `legal_sources`, `legal_source_files` (never `select *`, because embeddings/FTS are column-revoked).

## 4. Express API (C-02) ↔ n8n Webhooks Contract

Every webhook uses **POST**, **Header Auth** (`X-Mashoora-Secret`), and **Respond: Immediately** (returns `200 { "accepted": true }`).

| `task_type` / Event | n8n Webhook Path | Exact Payload Sent | Target Workflow |
|---|---|---|---|
| Document upload / retry | `/wf-01-ingest` | `{ "document_id": "<uuid>", "next_page": 1 }` | WF-01 |
| Document batch continuation (self-call) | `/wf-01-ingest` | `{ "document_id": "<uuid>", "next_page": 11 }` | WF-01 |
| `summary` | `/wf-02a-summary` | `{ "run_id": "<uuid>" }` | WF-02A |
| `timeline` | `/wf-02b-timeline` | `{ "run_id": "<uuid>" }` | WF-02B |
| `retrieval` | `/wf-03-retrieve` | `{ "run_id": "<uuid>" }` | WF-03 |
| `analysis` | `/wf-04-analyze` | `{ "run_id": "<uuid>" }` | WF-04 |
| `ask` | `/wf-05-ask` | `{ "run_id": "<uuid>" }` | WF-05 |

## 5. Parent Workflow ↔ Sub-Workflow Contracts (SW-01 to SW-05)

All sub-workflows use **Execute Workflow Trigger** (`Define using JSON example` or `Define using fields below`) so input/output schemas are strictly compatible across all 9 parent workflows.

| Sub-Workflow | Called By | Exact Input JSON | Exact Output JSON |
|---|---|---|---|
| **SW-01 Run Bootstrap** | WF-02A, WF-02B, WF-03, WF-04, WF-05 | `{ run_id, execution_id, model_id, prompt_version, schema_version, load_chunks: boolean, load_notes: boolean, load_legal: boolean }` | `{ started: boolean, run: {...}, documents: [...], chunks: [...], notes: [...], legal_sources: [...] }` |
| **SW-02 Model Call** | WF-02A, WF-02B, WF-04 | `{ system_prompt, user_prompt, model_id, schema_name, temperature? }` | `{ ok: boolean, parsed: {...}, tokens_in, tokens_out, error_message? }` |
| **SW-03 Citations** | WF-02A, WF-02B, WF-04, WF-05 | `{ run_id, case_id, owner_id, target_type: "event"\|"summary_claim"\|"analysis_item"\|"chat_message", items: [{ target_id, citations: [{ kind, document_id?, chunk_id?, legal_source_id?, note_id?, excerpt }] }] }` | `{ inserted_count, flagged_target_ids: [uuid], details: [...] }` |
| **SW-04 Embed** | WF-00, WF-01 | `{ texts: string[] }` | `{ embeddings: number[][], tokens_used: number }` |
| **SW-05 OCR Batch** | WF-00, WF-01 | `{ signed_url, start_page, end_page, mime_type }` | `{ total_pages_in_file: number\|null, pages: [{ page_number, text, ocr_confidence, quality, quality_notes }] }` |

## 6. Error & Watchdog Wiring

- **WF-06 (Error Handling):** Set in **Workflow Settings → Error Workflow** on **WF-01, WF-02A, WF-02B, WF-03, WF-04, WF-05**. Parent workflows MUST pass their own `{{ $execution.id }}` into SW-01 / `start_document` / `touch_document_heartbeat` so `find_execution_target` matches the exact execution ID reported by Error Trigger.
- **WF-07 (Watchdog):** Independent Schedule Trigger every 5 minutes; calls `fail_stale_runs(30, 10)` and `fail_stale_documents(15, 10)`.
