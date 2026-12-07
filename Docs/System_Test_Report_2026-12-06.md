# Mashoora – Full System Test Report

**Date:** 6 December 2026
**Scope:** the live web app (https://mashoora-web.vercel.app), the Express API (https://mashoora-api.vercel.app), the Supabase project "Mashora", the n8n Cloud workflows, and the links between them.

---

## 1. How the system was tested

| Area | What was done |
|---|---|
| **Web (live)** | Opened the landing page, sign-in, sign-up, a protected page (`/cases`), an unknown page, and the dev-only page (`/__dev/preview`) in a real browser. Checked the console for errors and the security headers. Downloaded the live JavaScript bundle and searched it for secrets. |
| **API (live)** | Called `/api/health`. Called protected endpoints with no token and with a fake token. Sent CORS pre-flight checks from the real app origin and from a foreign origin. |
| **n8n** | Called all six webhooks without the shared secret. Read every execution since 5 Dec 20:00 (327 executions) and opened the latest failed one to read its error. |
| **Supabase** | Listed all tables and row counts, every row-level security (RLS) policy, the column-level write grants, storage buckets and their limits, the security and performance advisors, and the state of every document and run. |
| **Links between parts** | Followed each AI task from the web (run row) through n8n (execution) back into Supabase (results) using the data already in the system. |

**Not covered:** clicking through the signed-in screens on the live site (no test account was created), and the Analysis task (it has never been run, see W-1).

---

## 2. Results at a glance

| Part | Result | Evidence |
|---|---|---|
| Landing, sign-in, sign-up, 404 | ✅ Pass | No console errors; deep links work; protected page redirects to sign-in. |
| Secrets in the browser bundle | ✅ Pass | No service-role key, webhook secret or n8n URL in the live bundle. |
| Dev preview in production | ✅ Pass | `/__dev/preview` shows "page not found" on the live site. |
| API health and authentication | ✅ Pass | Health shows Supabase and n8n configured; every protected endpoint answers 401 without a valid token. |
| CORS | ✅ Pass | Only `https://mashoora-web.vercel.app` is allowed. |
| n8n webhook protection | ✅ Pass | All 6 webhooks answer 403 without the secret header. |
| Supabase RLS | ✅ Pass | RLS is on for all 23 tables; every policy limits rows to their owner; the browser can only edit named columns. |
| WF-01 File processing | ✅ Pass | 6 files reached *Ready*; all 20 text chunks have embeddings; nothing stuck. |
| WF-02A Summary | ✅ Pass | 2 successful runs (15–34 s). |
| WF-02B Timeline | ✅ Pass | 3 successful runs (8–49 s). |
| WF-03 Legal retrieval | ✅ Pass | 2 successful runs (2–3 s). |
| WF-05 Ask the case | ⚠️ Unstable | **3 of 7 questions failed** (see W-2). |
| WF-04 Analysis | ❌ Never run | 0 executions in n8n, 0 analysis rows. |
| WF-07 Watchdog | ✅ Pass | Runs every 5 minutes, all successful. |
| Legal library | ⚠️ Thin | Only 1 source file (Penal Code, Book 3: 154 articles). |

---

## 3. Strengths

1. **Security is designed in, not added on.** The browser holds only the public key. The service-role key and the webhook secret live only on the API server, and a build check stops them from leaking. n8n refuses calls without the secret. Supabase lets each lawyer see only their own rows, and the browser can change only specific fields (for example a claim's edited text, never the AI's original text). Storage buckets are private and limit file type and size.
2. **Reliable task handling.** Every AI run has an idempotency key, so a double click does not start the work twice. Only one run per task type can be active at a time. If n8n cannot be reached, the run is marked *Failed* with a Retry button instead of staying stuck. A watchdog runs every five minutes and an error workflow (WF-06) marks failed work.
3. **The main pipeline works end to end.** Upload → OCR → chunks with embeddings → summary, timeline, legal retrieval and Ask all produced real results from the live web app.
4. **Traceable results.** Every run records its files, model and prompt version (11 of 11 successful runs). Results carry citations back to page and passage.
5. **Good product basics.** Arabic first with right-to-left layout, English as a second language, live status updates, clear error messages, security headers (HSTS, frame blocking, no-sniff, referrer and permissions policies).
6. **Clean data state.** No file or run is stuck in *Pending/Running*; all 154 legal articles and all 20 case chunks have embeddings.

---

## 4. Weaknesses and issues

Severity: **High** = a user-facing feature is broken or unproven. **Medium** = a risk or a quality gap. **Low** = clean-up.

| # | Severity | Issue | Detail |
|---|---|---|---|
| W-1 | High | **Analysis (WF-04) has never run.** | 0 executions, 0 analysis rows. Also, no lawyer has ever ticked "accept" on a legal source (0 accepted), and Analysis needs accepted sources or an explicit "continue without". The feature is unproven end to end. |
| W-2 | High | **Ask (WF-05) fails often: 3 of 7 questions.** | The n8n error is *"Model output doesn't fit required format"* in the Structured Output Parser: the model sometimes returns text that does not match the JSON format. |
| W-3 | High | **Misleading failure message.** | Failed runs show *"Temporary service error. Retrying automatically."*, but the run stays *Failed* and nothing retries (the WF-06 retry branch is untested). The lawyer waits for a retry that never comes. |
| W-4 | Medium | **Legal library has one source.** | Only Penal Code Book 3 is indexed. The look-up offers Criminal Procedure (150/1950 and 174/2025), Drugs (182/1960) and Weapons (394/1954), and all of them will answer "not found". Retrieval and Analysis quality depend on this library. |
| W-5 | Medium | **WF-02A, WF-02B and WF-04 may still call the archived SW-01.** | Per the last workflow review, only WF-03 and WF-05 were moved to the new SW-01 (`bE2DgTL1kEXEM7bu`). Summary and Timeline still work today, but they depend on an archived workflow. |
| W-6 | Medium | **Token and cost tracking is incomplete.** | Only 5 of 11 successful runs record tokens and cost, so AI spend cannot be monitored. |
| W-7 | Medium | **Supabase security advisor warnings.** | 19 database functions have no fixed `search_path`. Leaked-password protection (HaveIBeenPwned check) is off. |
| W-8 | Medium | **Rate limiting is per server instance.** | The API's 60-requests-per-minute limit lives in memory, so on Vercel each instance counts separately. It stops UI loops, not abuse. |
| W-9 | Low | **Orphan uploads.** *(Fixed 6 Dec: removed.)* | 14 objects in storage but 11 registered files: 3 uploads were never registered and nothing cleans them up. |
| W-10 | Low | **32 foreign keys without an index.** | No effect at today's size; needed before real volume. |
| W-11 | Low | **No Content-Security-Policy header** on the web app. | The other headers are in place. |
| W-12 | Low | **Test data in the live database.** *(Fixed 6 Dec: deleted, see 5.3.)* | 4 cases from 3 team accounts, including CV/resume PDFs uploaded to a criminal case, files named "نموذج اختبار" (test sample) and a joke case, plus 6 old failed files. |

---

## 5. Changes made in this session

### 5.1 Mock data removed from the web
- The landing page showed an invented case ("Case No. 1243 of 2026 – Felonies") with invented facts, page citations and a "possible contradiction". It is **removed** (`HeroMock.tsx` deleted, its English and Arabic text deleted).
- It is replaced by `HeroPanel.tsx`, which lists only what the product really does (upload; summary; timeline; provisions and Cassation principles; analysis; ask; notes) and states that results point to the page and passage.
- Input hints such as *"e.g. 1234 of 2026 misdemeanours"* are kept: they are placeholders in empty fields, not data.
- The development-only sample data (`src/dev/fixtures.ts`, `/__dev/preview`) is **not in the live site** (verified) and was kept as a developer tool.
- Test data in the database (W-12) was **not deleted**: it belongs to other team accounts and needs your decision.

### 5.2 New feature: request a law, a ruling collection or a book
A lawyer can ask the admin to add a source to the legal library, optionally with the PDF.

**For the lawyer**
- New page **Library requests** (`/library-requests`) in the header menu (and in the account menu on phones).
- Form: type (law or decree / Cassation principles / legal book / other), title, law number and year (for laws), link, details, and an optional PDF (up to 50 MB, upload progress shown).
- The lawyer sees each request's status (*Pending, In review, Added to library, Declined*) and the admin's reply.
- In the Legal tab, when an article look-up finds nothing, a link **"Request this law for the library"** opens the form with the law number and year filled in.

**For the admin**
- New page **Admin** (`/admin/library-requests`), shown only to admins: filter by status, see who asked (name and email), open the attached PDF through a 5-minute signed link, set the status and write a reply to the lawyer. Every review is written to `audit_events`.

**Database (migration `0006_library_requests`, applied to Supabase; file in `Docs/DB Scema & migrations/`)**
- `library_requests` table: the browser can only read its own rows; all writes go through the API.
- `app_admins` table: a user can only see whether they themselves are an admin. Admins are added by SQL only.
- `admin_list_library_requests()` function, callable only by the server.
- Private `library-requests` bucket: PDF only, 50 MB, uploads only into the user's own folder; nobody can read it from the browser.
- Verified: a normal user cannot insert, update, list other users' requests, add admins or call the admin function. No new advisor warnings.

**API (`backend/src/routes/libraryRequests.ts`)**
- `POST /api/library-requests` – checks the attachment really exists in the user's folder, is a PDF and is under 50 MB; at most 20 open requests per user.
- `GET /api/library-requests/:id/file-url` – the requester's own file.
- `GET /api/admin/library-requests`, `POST /api/admin/library-requests/:id`, `GET /api/admin/library-requests/:id/file-url` – admin only (403 for others).
- `GET /api/me` – tells the web app whether the user is an admin.

**Checked:** both apps type-check and build; the bundle secret check passes; the new endpoints answer 401 without a valid token; the form, validation and request cards render correctly in Arabic. The signed-in flow (send a request, admin review) still needs one manual run after deployment.

### 5.3 Test data deleted (6 Dec, on request)
- Deleted the 4 test cases with everything under them: 11 files, 16 pages, 20 text chunks, 18 runs and their results, summaries, timeline events, notes, Ask messages and citations.
- Deleted all 14 stored PDFs in `case-documents`, including the 3 orphan uploads.
- Kept: the 6 user accounts, the legal library (1 file, 154 articles) and the 36 audit-log rows.

---

## 6. Modifications still needed (in order)

1. **Make Ask reliable (W-2).** In WF-05, turn on the auto-fixing output parser or retry on failure, lower the temperature, and keep the JSON schema short. Target: 0 format failures in 20 test questions.
2. **Run Analysis end to end (W-1).** Accept at least one legal source on a case, run Analysis, then run it again with "continue without legal sources". Check the seven sections, citations and disclaimer.
3. **Fix the failure message (W-3).** Either make WF-06 really retry temporary errors, or change the text to "Use Retry to try again".
4. **Grow the legal library (W-4).** Ingest the files already in `RAG-Docs/` (Penal Code complete, Criminal Procedure Code 150/1950 and 174/2025) through WF-00, then the Drugs and Weapons laws. Use the new request page to collect what lawyers need next.
5. **Move WF-02A, WF-02B and WF-04 to the new SW-01 (W-5).**
6. **Record tokens and cost for every run (W-6)** so AI spend is visible.
7. **Supabase hardening (W-7):** turn on leaked-password protection (Auth → Settings) and set `search_path = ''` on the 19 listed functions.
8. ~~Clean up before real users (W-12, W-9)~~ – done 6 Dec.
9. **Later:** a shared rate limit (for example Upstash Redis or a Supabase table) (W-8), indexes for the 32 foreign keys (W-10), and a Content-Security-Policy header (W-11).

---

## 7. To finish the new feature

1. **Make yourself admin** (run once in the Supabase SQL editor):
   ```sql
   insert into public.app_admins (user_id)
   select id from auth.users where email = '<your admin email>'
   on conflict do nothing;
   ```
2. **Deploy** the API and the web app (push to GitHub; Vercel builds both).
3. **Try it:** sign in as a normal user, send a request with a PDF, then sign in as the admin, open the PDF and set it to *Added to library*. The lawyer should see the new status and the reply.
4. **Add accepted sources to the library** through WF-00 as today. The request page records the decision; it does not ingest the file by itself.
