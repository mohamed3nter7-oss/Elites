# Mashoora.ai — Web Platform Blueprint (C-01 React app + C-02 Express API)

## Context

The `Docs/` folder fully specifies the back half of Mashoora.ai (Supabase schema v1.2 + migrations 0002/0003, 9 n8n workflows, 5 sub-workflows, integration map), but the `Web/` repo is empty (only `README.md` + `.gitignore` on `origin/main` → github.com/mohamed3nter7-oss/mashora). This blueprint turns the docs into a concrete build plan for the web layer owned by X6: the React app (C-01) and the thin Express API (C-02), both on Vercel. It respects the hard rules from Architecture v1.1 §3/§8 and the integration map — the browser never holds the service-role key or n8n URL, never calls n8n, and starts every AI task through `POST /api/runs`.

## 1. The system at a glance

```
Browser (React, anon key + user JWT)
  ├── reads/writes under RLS ─────────────► Supabase (Postgres+pgvector, Auth, Realtime, Storage)
  ├── direct upload to bucket case-documents/{owner}/{case}/{doc}/{file}
  ├── Realtime: runs, case_documents (filter case_id=eq.X)
  └── POST/GET /api/* with Bearer JWT ───► Express (service-role key, n8n URL, X-Mashoora-Secret)
                                              ├── RPC create_run / cancel_run / find_legal_article / fail_run
                                              ├── insert case_documents, chat_messages(role=user)
                                              ├── storage signed URLs (300s)
                                              └── POST n8n webhook {run_id} | {document_id,next_page:1}
n8n (WF-00..07, SW-01..05) ── Postgres pooler / Supabase API ──► writes status + outputs ──► Realtime ──► Browser
```

## 2. Repository layout (inside `Web/`)

Two Vercel projects (Architecture §10), one Git repo, npm workspaces:

```
Web/
  package.json                # workspaces: apps/*, packages/*
  packages/shared/            # zod schemas + TS types shared by web & api
    src/enums.ts              # mirrors DB enums: doc_status, run_status, run_task_type, review_flag,
                              # event_type, summary_section, analysis_section, candidate_bucket, legal_status…
    src/api.ts                # request/response zod schemas for the 7 endpoints
    src/db.types.ts           # generated: `supabase gen types typescript`
  apps/web/                   # C-01 — Vite + React + TS  (env: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL)
  apps/api/                   # C-02 — Express on Vercel  (env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
                              #        N8N_WEBHOOK_BASE_URL, MASHOORA_WEBHOOK_SECRET, APP_ORIGIN)
```

Chosen stack (docs fix React/Express/Vercel/Vite env names; the rest are defaults): React 18 + TypeScript, React Router, TanStack Query (server state), `@supabase/supabase-js`, Tailwind + shadcn/ui (RTL via `dir` + logical `ms-/me-` utilities), `react-i18next` (ar/en), `react-pdf` (pdf.js) for the viewer, zod for validation everywhere.

## 3. Express API (C-02) — `apps/api`

```
apps/api/
  api/index.ts                # Vercel entry: export default app
  src/app.ts                  # cors(APP_ORIGIN only), json({limit:'100kb'}), requestId, routes, errorHandler
  src/middleware/auth.ts      # supabaseAdmin.auth.getUser(bearer) → req.user.id (owner_id NEVER from body)
  src/middleware/validate.ts  # zod body/params/query from packages/shared
  src/middleware/rateLimit.ts # per-user, in-memory/simple (Vercel-friendly)
  src/middleware/error.ts     # single error shape {error:{code,message,request_id}}; logs IDs+status only (FR-L2)
  src/lib/supabaseAdmin.ts    # service-role client
  src/lib/n8n.ts              # dispatch(path, body): POST with X-Mashoora-Secret, AbortController ~5s timeout
  src/routes/documents.ts
  src/routes/runs.ts
  src/routes/legal.ts
```

| Endpoint | Logic (from integration map §3) |
|---|---|
| `POST /api/documents` | body `{case_id, document_id, file_name, storage_path, mime_type, size_bytes, sha256?}` → check `storage_path` starts with `{user.id}/{case_id}/{document_id}/`, mime ∈ pdf/jpeg/png, size ≤ 50 MB, case owned & active → insert `case_documents` (id = document_id, status `pending`) → dispatch `/wf-01-ingest {document_id, next_page:1}` → `202 {document_id,status:'pending'}`. On n8n failure call `fail_document(…,'temporary')`. |
| `POST /api/documents/:id/retry` | owned & `status='failed'` → dispatch `/wf-01-ingest` → 202 |
| `GET /api/documents/:id/signed-url` | owned → `storage.from('case-documents').createSignedUrl(path, 300)` → `{signed_url, expires_in:300}` |
| `POST /api/runs` | body `{case_id, task_type, document_ids[], note_ids[], legal_source_ids[], params, idempotency_key, parent_run_id?}` → `rpc('create_run', {p_owner_id: user.id, …})` (DB does all ownership/readiness/accepted-source checks; map its exceptions to 400 messages) → if `ask` insert `chat_messages {role:'user', content: params.question, run_id}` → dispatch task webhook `{run_id}` (map: summary→`/wf-02a-summary`, timeline→`/wf-02b-timeline`, retrieval→`/wf-03-retrieve`, analysis→`/wf-04-analyze`, ask→`/wf-05-ask`) → on n8n error `fail_run(run_id, …, 'temporary')` → `202 {run_id, status:'queued'}` |
| `POST /api/runs/:id/retry` | owned & `failed` → re-dispatch `{run_id}` (start_run clears old outputs) |
| `POST /api/runs/:id/cancel` | `rpc('cancel_run', {p_run_id, p_owner_id: user.id})` |
| `GET /api/legal/article` | `?law_number&law_year&article` → `rpc('find_legal_article')` → `{found, article?}` |

Check exact `fail_run` / `fail_document` signatures in `Mashoora_schema_v1.2.sql:1485,1587` and `0002_workflow_review_updates.sql` when implementing.

## 4. React app (C-01) — `apps/web`

```
apps/web/src/
  main.tsx, App.tsx, router.tsx
  lib/supabase.ts             # anon client only
  lib/api.ts                  # fetch wrapper: adds Bearer session.access_token, VITE_API_BASE_URL, error shape
  lib/i18n.ts + locales/{ar,en}.json   # sets <html dir lang>; persists profiles.preferred_language
  hooks/useRealtimeTable.ts   # subscribe runs/case_documents filtered by case_id; cleanup on unmount (checklist)
  hooks/queries/*             # TanStack Query hooks per table (explicit column lists)
  components/
    StatusBadge.tsx           # file states (pending…failed) + run states (queued…canceled)
    FlagBadges.tsx            # review_flag[] → no_citation, conflicting_date, low_ocr_quality, handwritten_source, ambiguous_date
    CitationChip.tsx          # kind document → open S-08; legal_source → S-09; invalid never rendered
    RunProgress.tsx, RunStartButton.tsx (disabled while same task_type active — P7)
    FileChecklist.tsx (S-05)  # only ready/needs_review tickable, "New" label, never auto-tick new files
  pages/
    SignIn.tsx (S-01)  CasesList.tsx (S-02)  CaseWorkspace.tsx (S-03, tabs + Outlet)
    tabs/Files.tsx (S-04 upload panel)  Summary.tsx (S-06)  Timeline.tsx (S-07)  Legal.tsx (S-10 + article lookup)
         Analysis.tsx (S-11)  Ask.tsx (S-12)  Notes.tsx (S-13)  History.tsx (S-14)
    viewer/DocumentViewer.tsx (S-08)  LegalSourceCard.tsx (S-09)
```

Routes: `/signin`, `/cases`, `/cases/:caseId/{files|summary|timeline|legal|analysis|ask|notes|history}`, viewer as a drawer/modal with `?doc=&page=&citation=`. A `RequireAuth` guard redirects to `/signin?next=…` (UF-01).

### Data access per screen (what goes to Supabase directly vs Express)

| Screen | Direct under RLS | Via Express |
|---|---|---|
| S-02 Cases | select/insert/update `cases` (title, case_number, court, description, status) | – |
| S-04 Files | select `case_documents`; Realtime on it; pre-upload duplicate check by `sha256`; `storage.upload` to own folder | `POST /api/documents`, `/retry` |
| S-05 Checklist | select `case_documents` (+ last run's `run_documents` of same task_type to prefill — P2) | `POST /api/runs` |
| S-06 Summary | `case_summaries` (by version), `summary_claims`, `citations`; update `edited_text`, `edited_overview`, `review_status` | – |
| S-07 Timeline | `case_events` (+ citations, `parent_event_id`, `conflict_group`); update `review_status` (confirm/reject) | – |
| S-08 Viewer | `document_pages` (quality flag warning), `document_chunks` (explicit columns) | `GET /signed-url` (refresh on expiry) |
| S-09/S-10 Legal | `run_legal_candidates` + `legal_sources` (explicit cols); update `accepted` | `POST /api/runs` (retrieval, `params.summary_id`), `GET /api/legal/article` |
| S-11 Analysis | `analysis_items` grouped by 7 `analysis_section`s + citations; accepted candidates list; `case_notes` | `POST /api/runs` (`skip_legal:true` on explicit opt-out) |
| S-12 Ask | `chat_messages` + citations, `not_found` rendering | `POST /api/runs` (task `ask`, `params.question`) |
| S-13 Notes | insert/update `case_notes`; delete = set `deleted_at` | – |
| S-14 History | `run_history` view (+ `run_results` to reopen) | `/retry`, `/cancel` |

### The universal run flow (one hook, used by every AI tab)

`useStartRun(taskType)` → open checklist → generate `idempotency_key = crypto.randomUUID()` → `POST /api/runs` → receive `run_id` → `useRealtimeTable('runs')` updates status/progress → on `succeeded` invalidate the task's result queries → render. On `failed` show `error_message` + Retry.

### Upload flow (UF-03)

client validates type/size → compute SHA-256 (WebCrypto) → query duplicates → `document_id = randomUUID()` → `supabase.storage.from('case-documents').upload('{uid}/{case}/{doc}/{file}')` → `POST /api/documents` → row appears via Realtime with `pages_done / page_count`, `pages_flagged`.

## 5. Security checklist baked into the code (Architecture §8, handoff W4)

- `apps/web` has no service-role key, no n8n URL, no secret; add a CI/grep step that fails the build if `SERVICE_ROLE` or `webhook` appears in `apps/web/dist`.
- Never `select('*')` on `document_chunks`, `legal_sources`, `legal_source_files` (column grants will error anyway). Prefer explicit columns everywhere.
- Owner always from verified JWT in Express; CORS = app origin only; logs = IDs/status only.
- Realtime channels removed on unmount.
- Note: browser has no insert grant on `case_documents` or `chat_messages` — those inserts must stay in Express.

## 6. Build order (maps to handoff milestones W1–W4)

1. **Scaffold**: workspaces, shared enums/zod, generate DB types, Vercel configs, env files (`.env.example` only, no values committed).
2. **W1**: Auth + i18n/RTL + Cases + Files tab/upload + documents endpoints + Realtime on `case_documents`. *Gate 3: upload → WF-01 → live pages_done.*
3. **W2**: `/api/runs` (+retry/cancel), Checklist, Summary, Timeline (flags, side-by-side conflicts, linked detentions, show-rejected toggle), Viewer + signed URL, Realtime on `runs`.
4. **W3**: Legal retrieval 3 buckets + accept checkboxes + "relevance is not applicability" banner + article lookup + source card; Analysis (inputs panel, skip_legal); History; Notes; Ask.
5. **W4**: security checklist, copy-with-references (FR-K1), polish.

## 7. Verification

- Run schema + 0002 + 0003 on a Supabase project; create two users.
- `npm run dev` for web and api locally (Express via `vercel dev` or plain node); point at a test n8n or a stub webhook that just records `{run_id}`.
- Tests: two-user isolation via UI and direct API calls (expect 403/404); call `/api/runs` with a foreign `document_id` (expect 400 from `create_run`); call an RPC with a user token (expect permission denied); upload wrong type/oversize (rejected); unsigned storage URL fails; grep built bundle for secrets; Realtime status moves queued→running→succeeded during a real WF-02A run; citation chip opens correct page.
- Use the browser pane to walk the demo path in UF §8.
