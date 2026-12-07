# mashora
A lawyer assistant platform 

Mashoora.ai web platform: the React app (`frontend/`, C-01) and the thin Express API (`backend/`, C-02).
Design and contracts: `Docs/mashoora_web_blueprint_v1_0.md` and `Docs/mashoora_integration_map_v1_0.md`.

## Run locally

1. **Backend**: copy `backend/.env.example` to `backend/.env` and fill in `SUPABASE_SERVICE_ROLE_KEY` and `MASHOORA_WEBHOOK_SECRET`.
   ```
   cd backend && npm install && npm run dev      # http://localhost:4000/api/health
   ```
2. **Frontend**: copy `frontend/.env.example` to `frontend/.env.local` and fill in `VITE_SUPABASE_ANON_KEY`.
   ```
   cd frontend && npm install && npm run dev     # http://localhost:5173 (proxies /api to :4000)
   ```

## Rules (Architecture §8)

- The browser never holds the service-role key, the n8n URL or the webhook secret. `npm run build && npm run check:secrets` in `frontend/` verifies the bundle.
- The browser never calls n8n. File registration and every AI task go through the Express API.
- Never `select('*')` on `document_chunks`, `legal_sources` or `legal_source_files`.

## Status

- **W1 (done):** sign in / sign up, Arabic and English with right-to-left, cases (create, edit, search, archive), Files tab with direct upload to private storage, duplicate warning, live processing status, open original via signed link, retry. API: `POST /api/documents`, `POST /api/documents/:id/retry`, `GET /api/documents/:id/signed-url`.
- **W2 (done):** AI runs with live status (Realtime on `runs`), Stop and Retry; file checklist before every run (only Ready / Needs review files, New label, prefill from the last run of the same kind); Summary with versions, editable overview and claims (AI text kept), parties and roles, flags and "Unsupported"; Timeline with conflicts side by side, linked detention renewals, confirm / reject / restore, type and flag filters, show rejected; source viewer that opens the cited page with the excerpt and a warning on low-quality pages. API: `POST /api/runs`, `POST /api/runs/:id/retry`, `POST /api/runs/:id/cancel`.
- **W3 (done):** Legal tab (retrieval from a summary version or from chosen files; candidates in three groups – in force, not yet in force, doctrine – with the lawyer's accept checkbox; "relevance is not applicability" banner; exact article look-up; source card showing library data only); Analysis tab (setup with files, accepted legal sources ticked by default or an explicit "continue without legal sources", notes unticked by default; seven sections with explicit / inference labels, citations, Unsupported flag and disclaimer; versions and re-run with modified inputs); Ask tab (saved Q&A thread, files pre-ticked from the last question, optional accepted sources and notes, "not found in the selected files", retry); Notes tab (add, edit, delete with undo, link to a file); History tab (every run with its exact files, status, duration, model and prompt version; open result, retry, stop). API: `GET /api/legal/article`.
- **W4:** security checklist, integration test with the n8n workflows, and polish.

### Development preview

`npm run dev` in `frontend/`, then open `http://localhost:5173/__dev/preview`. It shows every case screen (summary, timeline, legal, analysis, ask, notes, history, checklist, run cards) with sample data and needs no sign-in; saving does not work there because there is no session. It exists only in development builds. To try the source viewer, put any PDF at `frontend/node_modules/.dev-sample/sample.pdf`.

PDF.js character maps, fonts and decoders are served from `/pdfjs/` on our own origin (see `frontend/vite.config.ts`), so Arabic PDFs render without a third-party CDN.
