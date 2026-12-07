# Mashoora.ai — Team Handoff & Shared Account Guide

Version 1.2 · 3 December 2026 · 6-Member Split: `X1`–`X5` (n8n Workflows on Shared Account) + `X6` (Web Platform on Vercel)

Read this file **first** before building. Every document in `sub-workflows/` and `workflows/` assumes the exact names, credentials, SQL migrations, and Web↔n8n contracts below.

---

## 1. Database Prerequisites (Run Once on Supabase SQL Editor)

**Owner: `X1` (First 30 minutes — blocks `X2`–`X6`)**

Run these three files **in order** before testing any workflow or Express endpoint:
1. `Mashoora_schema_v1.2.sql` (base tables, RLS, triggers, functions, `vector(1536)`).
2. `0002_workflow_review_updates.sql` (`case_documents.n8n_execution_id`, `heartbeat_at`, `touch_document_heartbeat`, `find_execution_target`, `fail_stale_runs`, `fail_stale_documents`).
3. `0003_n8n_vector_store_adapters.sql` (`match_case_chunks_n8n`, `match_legal_sources_n8n` for n8n's built-in `Supabase Vector Store` node).

---

## 2. Shared Credentials & Environment Variables (Create ONCE — Do Not Duplicate)

### On n8n Cloud (Created by `X1` — shared by `X1`–`X5`)

| Exact Credential Name | n8n Credential Type | Configuration Values | Used By |
|---|---|---|---|
| `Mashoora Webhook Secret` | **Header Auth** | Name: `X-Mashoora-Secret` · Value: `<32-char random shared secret>` *(hand exact value to `X6`)* | WF-01, WF-02A, WF-02B, WF-03, WF-04, WF-05, WF-06 |
| `Mashoora Supabase Postgres` | **Postgres** | Host: Supabase **Transaction Pooler** host · Port: `6543` · Database: `postgres` · User: `postgres.<project_ref>` · Password: `<DB password>` · SSL: `Require` | All 14 workflows |
| `Mashoora Supabase API` | **Supabase API** | Host: `https://<project_ref>.supabase.co` · Service Role Secret: `<SUPABASE_SERVICE_ROLE_KEY>` | WF-00, WF-01, WF-03, WF-05 |
| `Mashoora OpenAI` | **OpenAI** | API Key: `<OPENAI_API_KEY>` (Prepaid tier) | SW-02, SW-04, WF-03, WF-05 |
| `Mashoora OCR Provider` | **Header Auth** | Name: `Authorization` · Value: `Bearer <OCR_API_KEY>` *(updated by `X2` once O6 is locked)* | SW-05 |

**Shared n8n Variables:**
- `SUPABASE_URL`: `https://<project_ref>.supabase.co`
- `N8N_WEBHOOK_BASE_URL`: `https://<your-workspace>.app.n8n.cloud/webhook` *(hand exact base URL to `X6`)*

### On Vercel (Configured by `X6` — Strict Credential Separation)
- **React Web App (C-01 — Browser):** Holds ONLY `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`. **Never** holds `service_role`, `X-Mashoora-Secret`, or n8n URLs.
- **Express API (C-02 — Server):** Holds `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `N8N_WEBHOOK_BASE_URL`, `MASHOORA_WEBHOOK_SECRET` (matching `X1`'s `X-Mashoora-Secret`).

---

## 3. Team Ownership Split (`X1`–`X6`)

**Rule D22:** Exactly **one named owner** edits and saves each workflow on the shared n8n Cloud account. `X1`–`X5` own n8n workflows only; `X6` owns the entire Web Platform (React + Express).

| Member | Scope | Assigned Deliverables |
|---|---|---|
| **X1** | n8n Platform, Infra & Reliability | DB Migrations (`0001`–`0003`) + Shared n8n Credentials → `SW-01` → `WF-06` + `WF-07` → `WF-05` *(Should)* |
| **X2** | n8n Document Ingestion & OCR | `SW-05` (OCR Batch) → `WF-01` (Document Ingestion) → 100-page batch & live 3-page upload test |
| **X3** | n8n Embeddings, Corpus & Legal RAG | `SW-04` (Embed Batch) → `WF-00` (Corpus Ingestion, small verified demo set first) → `WF-03` (Legal Retrieval) |
| **X4** | n8n LLM Extraction & Analysis | `SW-02` (Model Call — all 5 schemas) → `WF-02A` (Summary) → `WF-04` (Defense Analysis) |
| **X5** | n8n Citations, Timeline & QA | `SW-03` (Citations Validator) → `WF-02B` (Timeline) → End-to-End Canary Isolation & Citation QA Gate |
| **X6** | Web Platform (React C-01 + Express C-02) | Thin Express API (7 endpoints on Vercel) + React UI (S-01..S-14, RTL AR/EN, Direct Storage Upload, Realtime, PDF Viewer, Legal Review UI) |

---

## 4. n8n Build Plan (`X1`–`X5`)

### Phase 1 — Sub-Workflows (All 5 in Parallel — Blocks Phase 2/3)
| Exact n8n Workflow Name | File | Owner | Target Done |
|---|---|---|---|
| `SW-01 Run Bootstrap` | `sub-workflows/SW-01_Run_Bootstrap.md` | **X1** | Thu 3 Dec (PM) |
| `SW-02 Model Call` | `sub-workflows/SW-02_Model_Call.md` | **X4** | Thu 3 Dec (PM) |
| `SW-03 Citations Validator` | `sub-workflows/SW-03_Citations_Validator.md` | **X5** | Thu 3 Dec (PM) |
| `SW-04 Embed Batch` | `sub-workflows/SW-04_Embed_Batch.md` | **X3** | Thu 3 Dec (PM) |
| `SW-05 OCR Batch` | `sub-workflows/SW-05_OCR_Batch.md` | **X2** | Thu 3 Dec (PM) *(wire shell now; plug O6 key once locked)* |

### Phase 2 — Error, Watchdog & Ingestion (Parallel)
| Exact n8n Workflow Name | File | Webhook Path | Owner | Depends On | Target Done |
|---|---|---|---|---|---|
| `WF-06 Error Handling` | `workflows/WF-06_Error_Handling.md` | *(Error Trigger)* | **X1** | Migration `0002` | Thu 3 Dec (Night) |
| `WF-07 Watchdog` | `workflows/WF-07_Watchdog.md` | *(Schedule 5 min)* | **X1** | Migration `0002` | Thu 3 Dec (Night) |
| `WF-01 Document Ingestion` | `workflows/WF-01_Document_Ingestion.md` | `/wf-01-ingest` | **X2** | `SW-04` (X3), `SW-05` (X2), `WF-06` (X1) | Fri 4 Dec (Noon) |
| `WF-00 Corpus Ingestion` | `workflows/WF-00_Corpus_Ingestion.md` | *(Manual)* | **X3** | `SW-04` (X3), `SW-05` (X2) | Fri 4 Dec (Noon) |

### Phase 3 — AI Task Workflows (Parallel)
| Exact n8n Workflow Name | File | Webhook Path | Owner | Priority | Depends On | Target Done |
|---|---|---|---|---|---|---|
| `WF-02A Summary` | `workflows/WF-02A_Summary.md` | `/wf-02a-summary` | **X4** | **Must** | `SW-01`, `SW-02`, `SW-03`, `WF-01` test chunks | Fri 4 Dec (Night) |
| `WF-02B Timeline` | `workflows/WF-02B_Timeline.md` | `/wf-02b-timeline` | **X5** | **Must** | `SW-01`, `SW-02`, `SW-03`, `WF-01` test chunks | Fri 4 Dec (Night) |
| `WF-03 Legal Retrieval` | `workflows/WF-03_Legal_Retrieval.md` | `/wf-03-retrieve` | **X3** | **Must** | `SW-01`, `WF-00` demo corpus, Migration `0003` | Sat 5 Dec (Noon) |
| `WF-04 Analysis` | `workflows/WF-04_Analysis.md` | `/wf-04-analyze` | **X4** | **Must** | `SW-01`, `SW-02`, `SW-03`, `WF-03` accepted sources | Sat 5 Dec (PM) |
| `WF-05 Ask The Case` | `workflows/WF-05_Ask_The_Case.md` | `/wf-05-ask` | **X1** | **Should** | `SW-01`, `SW-03`, Migration `0003` | Sat 5 Dec (Night — after Must items pass) |

---

## 5. Web Platform Build Plan (`X6` Only — Parallel With `X1`–`X5`)

| Milestone | Scope (`X6`) | Integrates With | Target Done |
|---|---|---|---|
| **W1 — Auth, Cases & Upload** | Supabase Auth (`S-01`), AR/EN RTL switch, Cases list/create/archive (`S-02`), Direct upload to private `case-documents` bucket (`{owner_id}/{case_id}/{document_id}/{file}`), Express `POST /api/documents`, `POST /api/documents/:id/retry`, `GET /api/documents/:id/signed-url`, Realtime on `case_documents` | `X1` (DB + secret), `X2` (`WF-01`) | Fri 4 Dec (Noon) |
| **W2 — Runs, Checklist, Summary, Timeline & Viewer** | Express `POST /api/runs`, `/retry`, `/cancel`; File Checklist (`S-05` — new files unticked); Summary (`S-06`), Timeline (`S-07` — flags, side-by-side conflicts, linked detentions), PDF Source Viewer (`S-08` — page jump + excerpt), Realtime on `runs` | `X4` (`WF-02A`), `X5` (`WF-02B`), `X1` (`WF-06`/`WF-07`) | Fri 4 Dec (Night) |
| **W3 — Legal Review, Analysis, History & Ask** | Express `GET /api/legal/article`; Legal Retrieval 3-bucket UI + accept/reject checkboxes (`S-10`) + Legal Source Card (`S-09`); Analysis UI (`S-11`, passes `params.skip_legal = true` on explicit opt-out); History (`S-14` via `run_history` view); Notes (`S-13`) & Ask (`S-12`, Express inserts `role='user'` row in `chat_messages`) | `X3` (`WF-03`), `X4` (`WF-04`), `X1` (`WF-05`) | Sat 5 Dec (Evening) |
| **W4 — Security & Code Checklist** | Verify zero `service_role` or n8n URLs in React bundle, explicit column lists on `document_chunks`/`legal_sources`/`legal_source_files` (never `select *`), Realtime cleanup on unmount, two-user RLS UI test | `X5` (QA Gate) | Sun 6 Dec (Noon Freeze) |

---

## 6. Cross-Team Sync Gates (3.5 Days to Feature Freeze)

| Gate | Time | Required Sign-Off |
|---|---|---|
| **Gate 1 — Infra & Contracts Locked** | Thu 3 Dec (T+1h) | **X1** runs Migrations `0001`–`0003`, creates 5 n8n credentials, and hands `X6` the Supabase keys, `X-Mashoora-Secret`, and `N8N_WEBHOOK_BASE_URL`. |
| **Gate 2 — Sub-Workflows Done** | Thu 3 Dec (Evening) | **X1–X5** unit-test `SW-01`..`SW-05`. **X6** finishes Auth + Cases + Express scaffold. |
| **Gate 3 — Upload → Ingestion Live** | Fri 4 Dec (Noon) | **X6** uploads a PDF from the Web App → **X2**'s `WF-01` ingests it → UI updates `pages_done` live via Realtime. **X3** indexes small demo corpus via `WF-00`. **X1** activates `WF-06` & `WF-07`. |
| **Gate 4 — End-to-End Demo Path Live** | Sat 5 Dec (Evening) | **X6** drives `WF-02A` (**X4**), `WF-02B` (**X5**), `WF-03` (**X3**), and `WF-04` (**X4**) from the UI with clickable citations opening the PDF viewer. **X1** + **X6** wire `WF-05` if Must items are green. |
| **Gate 5 — Feature Freeze & QA** | Sun 6 Dec (12:00 PM) | **X5** + **X6** pass Canary Isolation (FR-C5), Citation Validator (FR-F2), and two-user RLS tests. **X2** pre-processes the final demo case. Team records backup demo video. |

---

## 7. Mandatory Settings on WF-01, WF-02A, WF-02B, WF-03, WF-04, WF-05

Open **Settings (gear icon)** on each of those 6 workflows and set:
- **Error Workflow:** `WF-06 Error Handling`
- **Save Data Error Execution:** `All`
- **Save Data Success Execution:** `All` *(for defense demo on fictional data; switch to `Do not save` after defense)*
- **Execution Order:** `v1`

---

## 8. Compatibility Rules Across All Documents

1. **Parent Execution ID:** Every run workflow MUST pass `{{ $execution.id }}` into `SW-01 Run Bootstrap` (`execution_id` field). WF-01 MUST pass `{{ $execution.id }}` into `start_document` and `touch_document_heartbeat`.
2. **Frozen Inputs Only:** Express (`X6`) calls `create_run` and sends ONLY `{ "run_id": "<uuid>" }` (or `{ "document_id": "<uuid>" }` for WF-01) with header `X-Mashoora-Secret`.
3. **Built-in `Supabase Vector Store` Usage:**
   - Used natively in **WF-03** (`Get Many`, Query Name: `match_legal_sources_n8n`) and **WF-05** (`Retrieve Documents (As Tool for AI Agent)`, Query Name: `match_case_chunks_n8n`).
   - Not used for **inserting** into `document_chunks` or `legal_sources`; **WF-00** and **WF-01** embed via `SW-04` and upsert via the built-in `Postgres` node.
