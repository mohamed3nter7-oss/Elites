# Mashoora.ai — Architecture

Version 1.1 (updated after pre-build workflow review) · 3 December 2026 · Owner: Mohamed (documentation lead) · Based on PRD v1.1, User Flow v1.0, DB schema v1.2 and Migration 0002

## 1. Purpose and scope

This document fixes the technical shape of Mashoora.ai before workflow build starts: the components, what each one owns, how they talk, where the security boundaries are, and which decisions are already made. It is the reference for the DB Design, the per-workflow documents, the Testing Plan and the integration map.

- **C-nn** = component. **AD-nn** = architecture decision (Section 12). **R-nn** = risk (Section 13). **Proposed** = our recommendation, still to be confirmed.
- It describes the defense release (PRD priority M, then S). Later items are mentioned only where they affect the design.
- Provider names for OCR, LLM and embeddings are deliberately not fixed here. They are chosen after the benchmark (O6, O7) and sit behind replaceable steps.

## 2. What drives the design

| Driver | Source | Consequence |
|---|---|---|
| Every claim traces to a page and passage | PRD principles, FR-F2 | Model cites chunk IDs only; a code validator and a database trigger both check every citation |
| Unselected files must never reach the model | FR-C5 | n8n receives only a `run_id`; the file list is frozen in the database and every read joins it |
| The lawyer decides | FR-H1, D10, D11 | No AI task starts by itself; selections and accepted legal sources are stored with the run |
| Long jobs (100 pages now, 500 later) | D8 | Asynchronous run pattern, single-batch-per-execution ingestion, status stored in the database |
| Replaceable AI providers | D15 | Provider calls live in shared sub-workflows with a fixed input and output contract |
| Near-zero budget, 5 working days | D15 | Managed services, thin custom code, n8n does the work, OCR every page for MVP |
| Arabic first | D4 | Unicode normalization everywhere, Arabic prompts, right-to-left interface |
| Security and privacy | PRD section 10 | Row-level security, column grants, locked-down functions, split secrets, fictional data only |
| Reproducible runs | D7 | Every run stores its inputs, model ID and prompt version |

**Fixed constraints:** n8n Cloud as the engine, Supabase for data, auth and storage, React and a thin Express backend on Vercel, a team of six n8n specialists, a vibe-coded web app, no real client data on free tiers.

## 3. Components and trust boundaries

| ID | Component | Technology | Owns | Must never |
|---|---|---|---|---|
| C-01 | Web app | React on Vercel | Screens, direct upload to storage, live status, document viewer, Arabic and English with right-to-left | Hold the service-role key, call n8n, build prompts, decide which files a task may read |
| C-02 | Express API | Express on Vercel, thin | Token check, ownership check, creating runs, calling n8n, issuing signed links | Process documents, call OCR or LLM providers, hold business logic beyond validation |
| C-03 | n8n workflows | n8n Cloud | All processing and AI work (WF-00 to WF-07 + SW-01 to SW-05), output validation, error handling, watchdog | Trust IDs sent by a browser, keep secrets inside workflow JSON |
| C-04 | Database | Supabase PostgreSQL 15+, pgvector | Data, isolation, run state machine, citation checks, search functions | Be bypassed: rules live in constraints and triggers, not in workflow discipline |
| C-05 | Storage | Supabase private buckets | Originals (`case-documents`), legal corpus files (`legal-corpus`) | Serve a public URL |
| C-06 | Auth and Realtime | Supabase | Sessions, JWT, live row changes under row-level security | – |
| C-07 | Providers | OCR, LLM, embeddings | Text extraction, generation, vectors | Receive real client data on free tiers |

*Note: C-08 (stateless PDF utility on Vercel) was dropped before build; see AD-12.*

### Architecture diagram

```mermaid
flowchart TB
  WEB["<b>Web app (C-01)</b><br/>React on Vercel, source viewer"]
  EXP["<b>Express API (C-02)</b><br/>token and ownership checks"]
  N8N["<b>n8n workflows (C-03)</b><br/>WF-00 to WF-07, SW-01 to SW-05"]
  PROV["<b>AI providers (C-07)</b><br/>OCR, LLM and embeddings"]

  subgraph SUPA["Supabase"]
    AUTH["<b>Auth and Realtime (C-06)</b><br/>sessions, live run and file status under RLS"]
    DB["<b>PostgreSQL and pgvector (C-04)</b><br/>tables with row-level security<br/>run state machine, citation checks<br/>search and lifecycle functions"]
    STO["<b>Private storage (C-05)</b><br/>originals and legal corpus files"]
  end

  WEB -->|"POST /api/runs"| EXP
  EXP -->|"run_id and secret"| N8N
  N8N -->|"signed URLs, pages and prompts"| PROV
  WEB -->|"reads under RLS, Realtime, upload"| SUPA
  EXP -->|"create_run, signed links"| SUPA
  N8N -->|"RPC with service-role key"| SUPA

  style EXP fill:#e6f0ff,stroke:#2b6cb0,stroke-width:2px
```

Arrows show who calls whom. The browser reads Supabase under row-level security and starts every task through Express; it never holds the service-role key or the n8n address. (The same diagram is in `Mashoora_Architecture_Diagram_v1.1.md`, together with the run-pattern and ingestion sequence diagrams.)

**Who holds which credential**

| Place | Holds | Never holds |
|---|---|---|
| Browser | Supabase URL, anon key, the user's own session token | Service-role key, n8n URL, shared secret, provider keys |
| Express (Vercel environment variables) | Service-role key, n8n base URL, shared secret | Provider keys |
| n8n credentials | Service-role key, inbound Header Auth secret, OCR, LLM and embedding keys | – |
| Git repositories | Workflow JSON with pinned and static data removed, credential names without values | Any key or token; every commit is scanned for secrets |

## 4. The run pattern

One pattern serves every AI task (D12, D14). No screen waits on a long request.

**AI task (summary, timeline, retrieval, analysis, ask)**

1. The lawyer ticks files and clicks start in C-01.
2. C-01 calls `POST /api/runs` on C-02 with the user's token: case, task type, selected document, note and legal source IDs, parameters and an idempotency key.
3. C-02 verifies the token and calls the database function `create_run` with the owner taken from the token, never from the request body. The database checks ownership and readiness, requires legal sources to be already accepted (unless `params.skip_legal = true`), and freezes the selection. It returns a `run_id`.
4. C-02 calls the n8n webhook with `{run_id}` and the shared secret, in respond-immediately mode, and answers C-01 with `202 {run_id}`. If the n8n call fails, C-02 marks the run failed (temporary) so the screen shows Failed and Retry instead of a stuck Queued.
5. The workflow passes its own `{{$execution.id}}` to SW-01 (`start_run`), does its work, writes results, and calls `complete_run`. On error, WF-06 takes over.
6. C-01 follows the run row through Realtime, shows progress, then reads the result rows under row-level security.

No file IDs ever travel to n8n. The workflow asks the database for the run's frozen inputs.

**Document ingestion (WF-01)**

1. C-01 uploads the original straight to private storage at `{owner_id}/{case_id}/{document_id}/{file}`.
2. C-01 calls `POST /api/documents`. C-02 checks the path prefix, type, size and case ownership, inserts the file row as Pending, and calls the WF-01 webhook with `{document_id}`.
3. WF-01 processes **one batch per execution** (OCR every page via SW-05), saves pages and chunks, and if more pages remain, calls its own webhook `/wf-01-ingest` with `{document_id, next_page}` for the next batch. On the last batch it calls `finalize_document`. C-01 follows status and page counters through Realtime.

**Express endpoints**

| Endpoint | Purpose |
|---|---|
| `POST /api/documents` | Register an uploaded file and start WF-01 |
| `POST /api/documents/:id/retry` | Restart WF-01 for a failed file |
| `GET /api/documents/:id/signed-url` | Short-lived link for the viewer, after an ownership check |
| `POST /api/runs` | Create a run and call n8n |
| `POST /api/runs/:id/retry` and `/cancel` | Restart a failed run; cancel a queued or running one |
| `GET /api/legal/article` | Exact article look-up in the legal library |

**What the browser does directly under row-level security and column grants:** read cases, files, runs, results, events, claims, citations, candidates and history; create and update cases; write notes; change review status; edit summary claims; tick accepted legal candidates; upload to its own storage folder.

**n8n webhooks**

| Path | Body | Workflow |
|---|---|---|
| `/wf-01-ingest` | `{document_id}` (or `{document_id, next_page}` on chained batches) | WF-01 |
| `/wf-02a-summary` | `{run_id}` | WF-02A |
| `/wf-02b-timeline` | `{run_id}` | WF-02B |
| `/wf-03-retrieve` | `{run_id}` | WF-03 |
| `/wf-04-analyze` | `{run_id}` | WF-04 |
| `/wf-05-ask` | `{run_id}` | WF-05 |

Every webhook is protected by Header Auth with a shared secret. Its URL exists only in Express (and inside WF-01 / WF-06 credentials for self-chaining and retries). A repeated call is harmless: `start_run` refuses a run that is already running or finished.

**Failure, two-tier retry, and watchdog:**

- **Tier 1 (short transient errors):** n8n HTTP Request nodes calling OCR, LLM and embedding providers have `Retry On Fail` enabled for brief 429/5xx blips.
- **Tier 2 (longer backoff via WF-06):** On unhandled failure, n8n's Error Trigger passes the failed `execution.id`, workflow name, and error message (not the webhook body). WF-06 calls `find_execution_target(execution_id)` to resolve the active run or document, ignores any run already `succeeded` or `canceled`, classifies the error, and calls `fail_run` or `fail_document`. When `fail_run` returns `will_retry = true` (30, 60, 120 seconds, at most 3 attempts), WF-06 waits and re-calls the origin webhook; `start_run` clears the failed attempt's output and starts clean.
- **Watchdog (WF-07):** Runs every 5 minutes on a Schedule Trigger, calling `fail_stale_runs` (catches `running` > 30 min and `queued` > 10 min) and `fail_stale_documents` (catches `processing` > 15 min and `pending` > 10 min) so no screen is ever stuck on an endless spinner.

## 5. Data architecture

The full columns, keys and policies are in Schema v1.2 (`0001`) and Migration `0002_workflow_review_updates.sql`. This section fixes what the rest of the architecture relies on.

| Domain | Tables | Notes |
|---|---|---|
| Identity, cases | `profiles`, `cases` | Every user-owned table carries `case_id` and `owner_id` with composite foreign keys, so a row cannot point at another user's parent |
| Documents | `case_documents`, `document_pages`, `document_chunks` | A chunk never crosses a page; upserts on stable keys make retries safe; `case_documents` tracks `n8n_execution_id` and `heartbeat_at` (Migration 0002) |
| Legal library | `legal_source_files`, `legal_sources` | Shared and read-only for users; status and effective dates on every record; excluded files cannot be indexed |
| Runs and frozen inputs | `runs`, `run_documents`, `run_notes`, `run_legal_sources`, `run_results` | State machine in a trigger; selection frozen once a run starts |
| Outputs | `case_summaries`, `summary_claims`, `case_events`, `analysis_items`, `chat_messages`, `run_legal_candidates` | Written only while their run is running, and only by the right task type |
| Citations | `citations` | One table for every output; page and file name filled by the database |
| Notes and audit | `case_notes`, `audit_events` | Notes are soft-deleted so past runs stay valid |

**Database functions as the internal API.** Workflows call these through PostgREST (`/rest/v1/rpc/<name>`) with the service-role key. The browser roles cannot execute them.

| Function | Caller | Purpose |
|---|---|---|
| `create_run`, `cancel_run` | Express | Create and freeze a run; cancel it |
| `start_run`, `set_run_progress`, `complete_run`, `fail_run` | n8n | Run lifecycle |
| `start_document`, `touch_document_heartbeat`, `finalize_document`, `fail_document` | n8n | File lifecycle and batch heartbeat (Migration 0002) |
| `find_execution_target` | n8n (WF-06) | Resolve `n8n_execution_id` to active run or document (Migration 0002) |
| `fail_stale_runs`, `fail_stale_documents` | n8n (WF-07) | Clean up stuck queued/running runs and pending/processing files (Migration 0002) |
| `get_run_documents`, `get_run_notes`, `get_run_legal_sources`, `get_run_chunks` | n8n | Read a run's frozen inputs |
| `match_case_chunks`, `search_case_chunks_text` | n8n | Semantic and keyword search limited to the run's files |
| `match_legal_sources`, `search_legal_sources_text`, `find_legal_article` | n8n, Express | Legal search by status bucket; exact article look-up |
| `validate_citations`, `check_citation` | n8n | The citation validator |

**File isolation has five layers:** Express checks ownership; `create_run` checks every ID against the case and owner; every n8n read joins the run's frozen file list; row-level security limits the browser; triggers reject citations or outputs that do not belong to the run.

**Indexes and vectors:** HNSW cosine index on embeddings (1536 dimensions, fixed by the provider choice, O7); GIN full-text index on normalized Arabic text. Arabic is normalized with `normalize_arabic` (Unicode NFKC, diacritics and tatweel removed, alef, ya and teh-marbuta unified, digits mapped to ASCII) for both search and citation checks.

## 6. Workflow architecture

The system consists of **9 workflows (WF-00 to WF-07, with WF-02 split into WF-02A and WF-02B)** and **5 shared sub-workflows (SW-01 to SW-05)**.

**Template followed by every AI run workflow (WF-02A, WF-02B, WF-03, WF-04, WF-05)**

1. Webhook with Header Auth, respond immediately.
2. Validate that the body holds one UUID (`run_id`).
3. Call SW-01 (Run bootstrap), passing `run_id` and the **parent workflow's `{{$execution.id}}`** (stop quietly if the run cannot be started).
4. Load the frozen inputs returned by SW-01 (`get_run_*`).
5. Work in batches; report progress with `set_run_progress`.
6. Model call via SW-02 (except WF-03, which uses no generative LLM) with lightweight manual JSON validation in a Code node (required fields, types and allowed enums — no external npm packages on n8n Cloud; DB enums act as the final guard); retry once, then fail as permanent.
7. Validate citations via SW-03, then write outputs (IDs generated inside n8n so events, claims and their citations can be inserted together).
8. `complete_run` with the result JSON.
9. Any unhandled error goes to WF-06.

**Shared sub-workflows (SW-01 to SW-05)**

| ID | Name | Does |
|---|---|---|
| SW-01 | Run bootstrap | Calls `start_run` with the parent's `{{$execution.id}}`, loads frozen inputs, returns them in one shape |
| SW-02 | Model call | Provider call (HTTP Request with Retry On Fail), manual schema check, one retry on malformed JSON |
| SW-03 | Citations | Calls `validate_citations`, flags failures, saves valid citation rows |
| SW-04 | Embed | Batches texts to the embedding provider (HTTP Request with Retry On Fail) |
| SW-05 | OCR batch | Takes a signed file URL (or binary if provider requires) + page range; returns per-page array of `{page_number, text, confidence, handwriting_flag}` |

**The 9 workflows**

| ID | Name | Trigger | Reads | Writes |
|---|---|---|---|---|
| WF-00 | Corpus ingestion | Manual (one file per run) | Source file, file metadata | `legal_sources` with embeddings |
| WF-01 | Document ingestion | Webhook `{document_id}` (self-chains per batch) | Original file (via signed URL) | `document_pages`, `document_chunks`, file status |
| WF-02A | Summary | Webhook `{run_id}` | Run's chunks | `case_summaries`, `summary_claims`, `citations` |
| WF-02B | Timeline | Webhook `{run_id}` | Run's chunks | `case_events`, `citations` |
| WF-03 | Legal retrieval | Webhook `{run_id}` | Latest summary or run's chunks, legal library | `run_legal_candidates` (no generative LLM) |
| WF-04 | Analysis | Webhook `{run_id}` | Run's chunks, accepted sources, ticked notes | `analysis_items`, `citations` |
| WF-05 | Ask the case | Webhook `{run_id}` | Run's chunks, optional accepted sources, question | `chat_messages`, `citations` (sole AI Agent) |
| WF-06 | Error handling | Error Trigger | Failed `execution.id` via `find_execution_target` | Status and message via `fail_run` or `fail_document` |
| WF-07 | Watchdog | Schedule (every 5 min) | Stale runs and documents | Marks stale items failed via `fail_stale_runs` and `fail_stale_documents` |

**WF-00 design (Corpus ingestion).** Runs manually per file. Start with a small, manually verified corpus covering the Penal Code and Criminal Procedure articles needed for the demo scenario, verify retrieval on the golden set, then expand. Uses OCR on every page for MVP (same SW-05 path as WF-01), splits legislation by article (`المادة` and number including `مكرر`) and Cassation material by ruling/principle, embeds via SW-04, and upserts on `(file_id, chunk_key)`. Status, jurisdiction and dates come from `legal_source_files`; the database refuses excluded files or `unknown` status.

**WF-01 design (Document ingestion — single batch per execution, OCR every page).**
- Batch 1 calls `start_document(document_id, page_count, $execution.id)`. Chained batches (Batch 2+) call `touch_document_heartbeat(document_id, $execution.id)`.
- Each execution processes **one batch of pages** (Proposed: 10 pages) by calling SW-05 (OCR batch) with a short-lived signed storage URL and page range (avoiding downloading large files into n8n memory when the OCR provider accepts URLs).
- Text-layer inspection and heuristics (FR-B3 / PRD §7.8) are deferred post-defense; every page goes through OCR for MVP (conditional on O6 benchmark quality on digital pages).
- Pages are upserted on `(document_id, page_number)` with `extraction_method = 'ocr'` and quality flags (`low_confidence`, `handwritten`), split into chunks of roughly 800 tokens or fewer on paragraph boundaries (never crossing a page), embedded via SW-04, and upserted on `(document_id, page_number, ordinal)`.
- If more pages remain, WF-01 calls its own webhook `/wf-01-ingest` with `{document_id, next_page}` and ends cleanly, keeping execution time and memory safely inside n8n Cloud limits (R-02). If interrupted, Retry resumes from the first missing page without duplicates.
- After the final batch, WF-01 calls `finalize_document`, setting Ready, Needs Review or Failed.

**WF-02A (Summary) and WF-02B (Timeline) design.** Split into two independent workflows so two team members can build in parallel (D22), prompts and code steps stay focused, and a failure in one never blocks the other. Both use map-reduce on large cases (batches of ~20 pages with chunk IDs preserved, then merge) and validate citations via SW-03 **after** the merge.
- **WF-02A** extracts the overview, parties and roles, charges/cited articles, dates, places and amounts into `case_summaries` and `summary_claims`.
- **WF-02B** extracts events with type, date, precision and citations into `case_events`, normalizes dates in a Code node (Arabic-Indic numerals, Arabic month names), checks proposed `conflict_group` links, and links `detention_renewal` events to their `detention_order`.

**WF-03 design (Legal retrieval — deterministic, no generative LLM).** Extracts query text from the summary's charges and facts (or selected chunks), embeds queries via SW-04, runs `match_legal_sources` and `search_legal_sources_text` for each bucket (`main`, `not_yet_in_force`, `doctrine`), merges results by reciprocal rank fusion (RRF), keeps top K (Proposed: 10 per bucket), and runs `find_legal_article` for any article explicitly named in the summary. Writes ranked rows to `run_legal_candidates`. Because no generative LLM is used, WF-03 is fast, inexpensive, and cannot hallucinate legal text.

**WF-04 design (Analysis).** Deterministic multi-stage chain over selected chunks, accepted legal sources, and ticked notes. Produces the seven analysis sections in `analysis_items`, labels each point `explicit` or `inference`, and validates all citations via SW-03.

**WF-05 design (Ask the case — sole AI Agent).** Uses n8n's AI Agent node (showcased in the defense) with strictly read-only tools bound to the `run_id` (`match_case_chunks`, `search_case_chunks_text`, and optionally `get_run_legal_sources`). Answers strictly from retrieved chunks with SW-03 validated citations, or sets `not_found = true` when no supporting passage exists.

**WF-06 design (Error handling).** Assigned as the Error Workflow for WF-01 through WF-05. Because Error Trigger provides `execution.id` (not the webhook body), WF-06 calls `find_execution_target(execution.id)`. If no active target is found (e.g., the run was already `succeeded` or `canceled`), WF-06 stops silently. Otherwise it classifies the error as temporary or permanent, calls `fail_run` or `fail_document` with a safe user-facing message (no case text), and on temporary `will_retry = true`, waits the returned backoff and re-calls the origin webhook. *Testing note:* n8n Error Workflows fire only on real executions (via webhook), not on the editor "Test" button.

**WF-07 design (Watchdog).** Schedule Trigger every 5 minutes. Calls `fail_stale_runs(30, 10)` and `fail_stale_documents(15, 10)` via PostgREST RPC so crashed executions or dropped webhooks never leave runs stuck in Queued/Running or files stuck in Pending/Processing.

## 7. AI layer

| Task | Workflow | Mechanism | Model class (Proposed) |
|---|---|---|---|
| Page batch extraction (map) | WF-02A, WF-02B | Deterministic chain (SW-02) | Fast and low cost |
| Summary and timeline merge | WF-02A, WF-02B | Deterministic chain (SW-02) | Fast, or stronger if merging is weak |
| Legal retrieval | WF-03 | Embeddings + hybrid search + RRF + exact lookup | Embedding model only (no generative LLM) |
| Analysis | WF-04 | Deterministic chain (SW-02) | Strongest affordable |
| Ask the case | WF-05 | AI Agent node (read-only run-scoped tools) | Fast |
| Embeddings | WF-00, WF-01, WF-03, WF-05 | Batch HTTP (SW-04) | 1536-dimension embedding model |

**Citation protocol.** Each chunk in the model's context is tagged with its chunk ID. The model returns each claim with citations made of a chunk ID and an excerpt copied word for word. SW-03 calls `validate_citations`: the chunk must exist, belong to a file in the run, and contain the excerpt after Arabic normalization. Failed citations never reach the screen; their claim is flagged. Page number and file name come from the database. A trigger repeats the same check on every insert. Legal citations use only the IDs of accepted sources. The model never writes an article number or law text; the interface shows them from the legal library.

**Other rules.** Outputs are validated in a Code node with lightweight manual checks (required fields, types, enums — avoiding external npm dependencies on n8n Cloud). Prompts are Arabic, versioned, and stored with the run. Document text is treated as data: no model has a tool that writes to the database.

**Providers.** OCR, LLM and embeddings are called only through SW-02, SW-04 and SW-05, with normalized inputs and outputs, so a provider swap touches one workflow each. Benchmark 2 to 3 OCR candidates on about 10 pages (typed, stamped, handwritten) before choosing, verifying both digital-page quality and URL + page-range support. Token counts and a cost estimate are stored with each run.

**Cost and limits.** Batches run in sequence with Tier-1 HTTP Retry On Fail plus Tier-2 WF-06 backoff. Real client data never goes to a free tier. For the demo, use a prepaid paid tier as insurance against rate limits.

## 8. Web app and Express

**Web app structure.** Routes: sign in, cases list, and a case workspace with tabs Files, Summary, Timeline, Legal, Analysis, Ask, Notes and History, plus a document viewer. Reads go through the Supabase client under row-level security with Realtime on `runs` and `case_documents`. The viewer uses a PDF renderer with page jump on a signed link; images open directly. Interface text is in Arabic and English with right-to-left layout; documents and AI output stay Arabic.

**Rules for the vibe-coded code (review checklist).** The service-role key never appears in the front-end. The front-end never calls n8n. Every AI task starts through `POST /api/runs`. Queries on `document_chunks`, `legal_sources` and `legal_source_files` list their columns explicitly, because embeddings are not readable by the browser. Status badges follow the states in the User Flow. Realtime subscriptions are cleaned up when a screen closes.

**Express structure.** Middleware: verify the user's token, validate the body (a schema library), rate-limit per user, attach a request ID, return one error shape, and log IDs and status only. CORS allows the app origin only. The n8n call has a short timeout. For `ask` runs, Express inserts the user's `chat_messages` row (`role = 'user'`) using `service_role` since `authenticated` has read-only access to `chat_messages`. Vercel functions accept only small bodies and run for a short, plan-dependent time; that is why uploads go directly to storage and everything long runs in n8n.

## 9. Security controls and how they are verified

| Threat | Control | Verified by |
|---|---|---|
| One lawyer reads another's case | Row-level security, composite owner keys, private storage | Two-account test through the UI and the API |
| Unselected file reaches the model | Frozen selection, every read joins it | Canary-string test (FR-C5) |
| Fabricated citation or article | Validator, insert trigger, library-only legal text | Tests with fake chunk, wrong file, altered excerpt, nonexistent article |
| Someone calls an n8n webhook | Header Auth, secret URL held only by Express | Call without secret fails |
| Browser calls internal functions | Execute rights revoked, service role only | Call a function with a user token fails |
| Key leakage | Environment separation, secret scan before each Git commit | Scan and manual review |
| Case text in logs | IDs and status only; execution data off after demo | Log review (FR-L2) |
| Direct file access | Private buckets, short-lived signed links | Unsigned URL fails |

## 10. Deployment and environments

| Item | Setup (Proposed) |
|---|---|
| Supabase | One project is the demo environment. A second scratch project runs `Mashoora_schema_tests.sql`, which writes test rows. |
| Migrations | `0001` is schema v1.2. `0002` is `0002_workflow_review_updates.sql`. Every later change is a new numbered file in Git, never an edit of an old one. |
| Vercel | One project for the web app and one for Express, with environment variables set as in Section 3. |
| n8n Cloud | One instance, one named owner per workflow who saves changes (D22). Workflow JSON exported to a private Git repository after each significant change. |
| Watchdog | WF-07 Schedule Trigger every 5 minutes calling `fail_stale_runs` and `fail_stale_documents` (alternative: `pg_cron`). |
| Demo | Case pre-processed before the session, short live upload, recorded backup on 6 December, prepaid provider balance. |

## 11. Quality attributes

- **Performance:** a 100-page case is processed in chained batches without blocking the interface or hitting n8n Cloud execution limits; the time target is set after the first run. The design handles 500 pages by adding chained batches and, for summaries, one more merge level; it is tested at about 100 pages and stated that way at the defense.
- **Reliability:** each finished batch is saved at once; retries are idempotent; two-tier retry plus WF-07 Watchdog ensure every run and file has an accurate, visible state.
- **Observability:** the `runs` table (status, attempt, error code, tokens, cost, duration), `audit_events`, and n8n execution history. Keep execution data saved during the defense demo (fictional data only, so the instructor can inspect runs); after the defense, set "Save successful executions" to off (R-08).
- **Maintainability:** replaceable providers, sub-workflows, versioned prompts, numbered migrations, one owner per workflow.

## 12. Key decisions

| ID | Decision | Why, and what we rejected |
|---|---|---|
| AD-01 | Express is the only door from the browser to n8n | Hides the secret and enforces ownership. Rejected: browser calling n8n webhooks. |
| AD-02 | n8n receives only a `run_id` or `document_id` | The client cannot choose what a workflow reads. Rejected: sending file ID lists. |
| AD-03 | Rules live in the database (state machine, citations, isolation) | Holds even when a workflow has a bug. Rejected: relying on workflow discipline. |
| AD-04 | Asynchronous runs with Realtime status | No long requests. Rejected: waiting on one HTTP call, or polling. |
| AD-05 | pgvector in Supabase with semantic plus keyword search | One database, joins to the frozen file list. Rejected: a separate vector service. |
| AD-06 | Browser uploads directly to storage | Express on Vercel cannot take a 50 MB body. |
| AD-07 | Providers behind sub-workflows with fixed contracts | Swap without redesign. |
| AD-08 | A chunk never crosses a page | Every citation has exactly one page. |
| AD-09 | Map-reduce for large cases | Keeps each model call inside limits. |
| AD-10 | n8n reaches the database through PostgREST RPC with the service-role key | Simple on n8n Cloud. Alternative: the Postgres node on the pooler if throughput needs it. |
| AD-11 | One demo database plus a scratch project for destructive tests | Keeps demo data safe. |
| AD-12 | **Dropped PDF utility (C-08); OCR every page for MVP** | A PDF rendering utility on Vercel serverless hits size/timeout limits, and Arabic text-layer heuristics are fragile (R-01). OCR cost is tiny (~$4/1,000 pages on Mistral ≈ $0.40 per 100-page case). Conditional on O6 benchmark passing on digital pages. Text-layer optimization deferred post-defense. |
| AD-13 | **WF-01 processes one batch per execution and self-chains** | Keeps every execution well within n8n Cloud time/memory limits (R-02) and resumes cleanly from the last saved batch on failure. |
| AD-14 | **Split WF-02 into WF-02A/WF-02B; WF-03 deterministic (no LLM); WF-05 sole AI Agent** | Enables parallel team build (D22), keeps retrieval fast and hallucination-free, and concentrates the AI Agent showcase cleanly in WF-05. |

## 13. Risks

| ID | Risk | Mitigation |
|---|---|---|
| R-01 | ~~Per-page text-layer extraction in n8n Cloud~~ **Mitigated by AD-12**; remaining risk: OCR quality on digital pages | Verify digital-page accuracy in the O6 benchmark before locking the provider |
| R-02 | n8n Cloud plan limits on execution time, memory or concurrency hurt a 100-page case | Single-batch-per-execution chaining in WF-01 (AD-13), signed URLs to OCR, sequential processing; verify exact plan limits today |
| R-03 | Arabic OCR is weak on handwriting | Attempt, flag, never rely silently (D13) |
| R-04 | Provider rate limits or free-tier privacy terms | Two-tier retries + prepaid tier for the demo; fictional data only |
| R-05 | A run stays Queued or a file stays Processing if n8n crashes or is unreachable | Express marks unreachable runs failed; WF-07 Watchdog clears stale queued/running runs and pending/processing files |
| R-06 | Legal corpus gaps (O1, O2, O4) weaken retrieval | Start WF-00 with a small manually verified demo corpus, validate on golden set, then expand; DB refuses unknown-status records |
| R-07 | Generated front-end code bypasses Express or leaks keys | The checklist in Section 8 and a code review before the freeze |
| R-08 | n8n execution history stores case text | Fictional data only during defense (keep execution data on for instructor walkthrough); turn off "Save successful executions" afterward |
| R-09 | Row-level security or Realtime behaves differently from expectation | Run the two-account test and a live status test on Day 1 |

## 14. Open items and pre-build checks

- **O6** OCR provider and **O7** LLM and embedding providers (embedding size fixed at 1536).
- **O1, O2, O4** corpus completeness; **O13** one owner per workflow.
- **Pre-build checks (today):**
  1. Confirm n8n Cloud plan limits (max execution time, memory, concurrent executions).
  2. Confirm the chosen OCR provider accepts a signed URL + page range and returns per-page results.
  3. Confirm sub-workflow execution ID behavior in n8n (verifying parent `{{$execution.id}}` passed into SW-01 matches what Error Trigger reports to WF-06).
- Batch sizes and chunk size are tuned after the first run and recorded in the workflow documents.

## 15. Next documents

The DB Design document expands Section 5. Each workflow document (WF-00 through WF-07, SW-01 through SW-05) expands its entry in Section 6. The Testing Plan takes its tests from Section 9. The integration map covers the webhook table and endpoints in Section 4.
