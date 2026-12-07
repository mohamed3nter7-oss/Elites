# Mashoora.ai — Product Requirements Document (PRD)

Version 1.1 (updated after pre-build workflow review) · 3 December 2026 · Owner: Mohamed (documentation lead)

AI assistant for Egyptian criminal-defense lawyers. Built with n8n, Supabase, React and Express.

| Item | Detail |
|---|---|
| Version | 1.1 (updated from v1.0: workflow review changes + §13 schema sync) |
| Date | 3 December 2026 |
| Document owner | Mohamed (documentation lead) |
| Team | 6 members, all n8n specialists; web app and UI/UX are vibe-coded |
| Context | Graduation project of the AI automation with n8n program. Live defense on **Monday 7 December 2026**, evaluated by the program instructor. |
| Status | Scope locked through decisions D1 to D22 (Section 17). Open items are listed in Section 18. |
| Relationship to the brief | Replaces the brief `Mashoora_ai_Project_Documentation_EN.md` (v1.0, 19 Nov 2026) where the two differ. The 30-day plan in the brief is replaced by the 5-day plan in Section 14. |
| Companion documents | User Flow v1.0, Architecture v1.1 + Diagrams v1.1, DB Schema v1.2 + Migration 0002, per-workflow documents, Testing Plan, Workflow and Web Integration Map. |

**How to read this document**
- Sections 1 to 5 explain what we are building and why.
- Sections 6 and 7 hold the requirements. Each requirement has an ID (for example FR-E4) that the workflow, test and database documents reference.
- Priority codes: **M** = must be working in the defense demo, **S** = should be included if time allows, **C** = could, only after the defense.
- Anything marked **Proposed** is our recommendation and still needs the team or the lawyer to confirm it.

## 1. Executive summary

Mashoora.ai is a web assistant for Egyptian criminal-defense lawyers. A lawyer creates a case, uploads its documents (police reports, prosecution interrogations, forensic reports, hearing minutes, defense memos), and the system turns them into reviewable material: a summary, extracted parties and facts, a chronological timeline, and a list of candidate legal provisions and Cassation principles. On request, it produces a structured legal analysis that points out contradictions, weaknesses and missing evidence.

The product is built around one idea: **every important statement must trace back to its source, and the lawyer decides which files and which legal sources the AI may use in each task.** The system is an assistant. It does not replace professional legal judgment and does not guarantee that any output is correct.

For the 7 December defense, the MVP covers the complete path from upload to analysis for criminal cases, working end to end on a case of about 100 pages and designed to scale to 500 pages. The core is implemented as n8n workflows, which is the central technology of the program that this project graduates from.

## 2. Problem and opportunity

Criminal case files are long, mixed in quality (typed pages, scanned pages with stamps, handwritten pages) and spread across several procedural stages. Lawyers must reconstruct what happened and when, and spot contradictions between statements and reports, usually by reading everything by hand.

**How the lawyer works today.** Based on one interview, the lawyer coordinates through WhatsApp and uploads files from a computer to a general-purpose chatbot such as Claude or ChatGPT for help. This has four weaknesses that Mashoora.ai addresses:

| Weakness of the current way | Consequence | Mashoora.ai response |
|---|---|---|
| Files are re-uploaded for every conversation; there is no persistent case workspace | Lost context, repeated work | A case workspace that keeps documents, timeline, summary and runs |
| Answers do not point to a page and passage | The lawyer cannot verify quickly | Clickable citations that open the page and show the original excerpt |
| No control over which files the model sees | Irrelevant or unwanted material influences the answer | A per-run file checklist; unselected files never enter the model context |
| No Egyptian criminal legal library with status and version | Risk of citing a provision that does not apply or is not yet in force | A curated corpus with source type, status and effective date |

**Evidence level.** One practicing lawyer confirmed that he needs a tool like this and sees a gap in the market. That is an early signal from one practitioner, not market validation. We must describe it that way at the defense. After the defense, the plan includes 5 to 10 further lawyer interviews (Section 16).

## 3. Goals, non-goals and success criteria

### 3.1 Goals
- **G1.** Demonstrate a complete, working path on a criminal case: upload, text extraction, summary, timeline with clickable citations, legal retrieval with lawyer review, and on-demand analysis.
- **G2.** Make traceability and lawyer control visible, not just claimed: citations that open the right page, exact file lists stored per run.
- **G3.** Use n8n as the core engine, with documented, tested and error-handled workflows.
- **G4.** Leave a foundation that can become a startup product after the defense (clean schema, replaceable AI providers, security basics).

### 3.2 Non-goals for this release
- Practice areas other than criminal law.
- Multiple lawyers per firm, roles, billing, client portal, court-system integrations.
- Exact on-page highlighting of cited text (we open the page and show the excerpt instead, decision D5).
- Reliable handwriting recognition. We attempt it and flag the result (decision D13).
- Compliance certification or data-residency guarantees (a review is planned after the defense).

### 3.3 Success criteria
All targets below are **proposed** and will be measured on the demo case and on questions supplied by the lawyer.

| Criterion | Target | How it is measured |
|---|---|---|
| Citation validity | 100% of displayed citations point to an existing chunk of a file selected for that run | Automated validator; unit tests |
| File isolation | 0 leaks of unselected files into model context or output | Canary-string integration test (FR-C5) |
| Citation coverage | At least 90% of timeline events carry a valid citation without manual fixing; the rest are flagged | Count on the demo case |
| Legal retrieval quality | Correct provision among the top 5 for most of 10 to 20 lawyer-supplied questions (target set after first measurement) | Precision@5 and Recall@5 on a golden set |
| Processing time | A 100-page case is processed within a time the team agrees after the first run (initial guess: 15 minutes) | Timestamps stored per run |
| Defense readiness | The live demo completes the full path without manual intervention; a recorded backup exists | Rehearsal on 6 December |

## 4. Users and permissions

**Primary and only user type: the criminal-defense lawyer.** The lawyer creates cases, uploads documents, reviews summary and timeline, selects files and legal sources, and runs analysis. The lawyer is the paying user in the future business model; billing is out of scope for this release (decision D9).

**MVP permission model.** Each user has an isolated workspace. A user can read and change only the cases and files they own. Authorization is enforced in the database (row-level security) and in the backend, not only in the interface. Original documents sit in private storage and are only reachable through short-lived signed links.

## 5. Scope

Because only five working days remain before the defense, the full feature set of the brief is split into three levels. A feature appears in the demo only if it works from start to finish, even in a simple form.

| Level | Features | Notes |
|---|---|---|
| Must (M) | Sign in and case management; Upload, per-page OCR, page and chunk storage, processing status; Summary and fact extraction with citations; Timeline with clickable citations and automatic review flags; Per-run file checklist with the exact file list stored; Legal library and retrieval with accept or reject by checkbox; On-demand analysis with citations; Error handling, retry and watchdog | This is the core of the demo |
| Should (S) | Ask the case: question and answer over selected files with citations; Confirm or reject timeline events; Simple notes included in analysis when ticked; Edit summary and facts; Copy results with references; File fingerprint and idempotent retry; Automatic text-layer quality check (FR-B3, §7.8) | Built after the Must items work |
| Cut / later (C) | Manual event editing, exact highlighting, full audit log, PDF or Word export templates; Comparison between runs (runs are stored, not diffed); Three independent persistent checklists (we use one checklist per run); Lawyer-uploaded legal sources; Firms, roles, billing, handwriting improvements | Listed in the roadmap, Section 16 |

## 6. Product principles

- **The lawyer decides.** AI suggests; the lawyer confirms, rejects and chooses inputs.
- **Opt-in file selection.** Files enter a task only when the lawyer ticks them. New uploads are never added silently to an earlier selection.
- **Isolation is enforced in code.** The filter on selected files runs inside the database query. Telling the model to ignore other files in the prompt is not a control.
- **Every material claim has a source or a flag.** A summary claim or timeline event without a valid citation is marked unsupported and needs review.
- **Never invent.** The system must not produce an article number, legal text, file name or page number that is not in our records.
- **Keep the layers apart.** Original documents, extracted text, lawyer notes, and AI outputs are stored and shown separately.
- **Relevance is not applicability.** A retrieved provision is a candidate. Whether it applies is the lawyer's decision.
- **Every run is reproducible.** Each run stores its inputs, model, prompt version and result.
- **Legal status matters.** A provision shows whether it is in force, not yet in force, or repealed, with its effective date.

## 7. Functional requirements

### 7.1 Accounts and cases (module A)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-A1 | Sign up, sign in and sign out with Supabase Auth; session handling | M | A visitor who is not signed in cannot open any case page or file link. |
| FR-A2 | Create, list, open and archive cases (title, optional case number and court) | M | A new case appears in the list and opens to an empty workspace. |
| FR-A3 | Data isolation between users | M | With two test accounts, user B cannot list, read or download any row or file of user A, through the UI or by calling the API directly. |
| FR-A4 | Interface in Arabic (right-to-left) and English, chosen by the user. Legal content and AI outputs are always Arabic. | M | Switching language changes interface text and layout direction only; documents and outputs stay in Arabic. |

### 7.2 Document upload and processing (module B, workflow WF-01)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-B1 | Upload PDF, JPG, JPEG and PNG. Validate extension and MIME type, size, and that the case belongs to the user. | M | Wrong type, oversize or foreign-case uploads are rejected with a clear message. Size and page limits are configurable (proposed: 50 MB and 500 pages per file, confirmed after OCR provider choice). |
| FR-B2 | Store originals in private storage; open them only through short-lived signed links | M | A direct storage URL without a valid signed token returns an error. |
| FR-B3 | *(Deferred optimization — MVP runs OCR on every page, conditional on O6 benchmark)* Choose the text path per page: use the PDF text layer when reliable, otherwise run OCR. | S | For MVP, all pages go through OCR. Post-defense optimization: a digital PDF with a reliable text layer skips OCR; a garbled text layer falls back to OCR. |
| FR-B4 | Store text page by page and split into chunks with stable IDs that carry document, page and order | M | For any chunk, the system can return its file name, page number and original text. |
| FR-B5 | File and page status: Pending, Processing, Ready, Needs Review, Failed. Pages with low OCR confidence or handwriting are flagged. | M | The case page shows a status per file and the number of flagged pages. |
| FR-B6 | Process in batches of pages (one batch per execution, self-chained), saving each batch as soon as it finishes; show progress in the UI | M | A 100-page file shows progress while processing and keeps finished pages if a later batch fails. |
| FR-B7 | Retry a failed file or page without creating duplicate records | S | Retrying twice leaves one set of pages and chunks. |
| FR-B8 | Compute a SHA-256 fingerprint per file to detect duplicates and changed copies | S | Uploading the same file twice shows a duplicate warning. |

### 7.3 File selection checklist (module C)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-C1 | Checklist of the case files with name, type, page count and status; Select all and Clear all; selected count | M | Only files in status Ready or Needs Review can be ticked. |
| FR-C2 | One checklist is shown before every run (summary, timeline, analysis, ask the case). The selection is saved with that run. | M | The run record lists the selected document IDs. |
| FR-C3 | Newly uploaded files are never selected automatically | M | After a new upload, previous selections stay unchanged. |
| FR-C4 | The backend verifies that every selected file belongs to the case and to the user, freezes them in the database, and sends only `run_id` to n8n | M | A request with a foreign file ID is rejected before reaching n8n. |
| FR-C5 | File filtering happens inside the retrieval query, before any model context is built | M | Canary test: two files with unique marker strings; selecting only file A never returns file B's marker in context or output. |
| FR-C6 | Each run stores the exact list of files actually used | M | The run history shows the file list for every run. |

### 7.4 Summary and fact extraction (module D, workflow WF-02A)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-D1 | Generate a summary using only the selected files. Large cases use staged summarization (per batch, then merged). | M | A 100-page case produces a summary without exceeding model limits. |
| FR-D2 | Extract parties and roles (accused, victim, witness, arresting officer, prosecutor, other), charges and cited articles, key dates, places and amounts | M | Output validates against the schema; roles use the allowed list. |
| FR-D3 | Every material claim carries at least one valid citation, or is marked unsupported and needing review | M | No claim is shown without either a citation or the unsupported flag. |
| FR-D4 | Validate the model output against the expected structure; retry once on failure, then mark the run Failed with a message | M | A malformed output never reaches the UI. |
| FR-D5 | Edit summary and facts. Edits are stored separately from the AI output. | S | The original AI version stays retrievable. |

### 7.5 Timeline (module E, workflow WF-02B)

Each event has: title, date or date range, date precision (exact, month, year, approximate), description, event type, review status, and one or more citations.

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-E1 | Build events in chronological order from the selected files | M | Events sort by date; events with unknown dates appear in a separate group. |
| FR-E2 | Normalize dates written in different formats, including Arabic-Indic numerals. Gregorian dates are primary; Hijri support only if the lawyer asks. | M | Test set of date strings in several formats is parsed correctly. |
| FR-E3 | Show conflicting dates or accounts side by side; never merge them silently | M | Two documents giving different dates for one event produce a conflict marker with both citations. |
| FR-E4 | Review model B: all events appear immediately as AI-extracted. The system flags automatically: no valid citation, conflicting date, low OCR quality or handwritten source page, ambiguous date. | M | Flagged events show a Needs review badge; the lawyer is not forced to approve unflagged events. |
| FR-E5 | Confirm or reject an event; rejected events are hidden by default and recoverable | S | Status changes are saved and shown. |
| FR-E6 | Criminal event types: incident, arrest, search, police report, prosecution interrogation, detention order, detention renewal, referral, hearing, forensic report, other. Detention orders and renewals keep their dates and durations when stated. | M | On the demo case, the detention sequence appears as linked events. |
| FR-E7 | Rebuilding the timeline creates a new run; earlier runs stay available | M | History lists previous timelines with their file lists. |

### 7.6 Citations and source viewer (module F)

A citation holds: `document_id`, `file_name`, `page_number`, `chunk_id`, `quoted_excerpt`, `kind` (`document`, `legal_source`, `note`). Character offsets and bounding boxes are optional and not required.

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-F1 | Clicking a citation opens the document viewer on the cited page and shows the original excerpt | M | In a test case, every citation opens the correct file and page. |
| FR-F2 | Deterministic citation validator (SW-03 calling `validate_citations`, plus DB insert trigger): the chunk exists, belongs to a selected file, the page is valid, and the excerpt matches the chunk text after Arabic normalization (diacritics, alef and ya forms) | M | A fabricated chunk ID, a foreign file, or an excerpt not found in the chunk is rejected and the claim is flagged unsupported. |
| FR-F3 | Check authorization on every open of a document or excerpt | M | A citation link opened by another user is denied. |
| FR-F4 | Citations to legal sources open a source card: law, article, text, source file, status, effective date | M | The card shows data only from the legal library record. |

### 7.7 Legal library and retrieval (module G, workflows WF-00 and WF-03)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-G1 | Corpus ingestion workflow (WF-00, one file per run): extract text via OCR, split legislation by article (المادة), split Cassation material by ruling and principle, store metadata | M | Searching an article number returns exactly that article text and its source file and page. |
| FR-G2 | Metadata per record: title, source_type (legislation, case law, doctrine), jurisdiction, law number and year, article number, status (in force, not yet in force, repealed), effective_from, effective_to, source file, page | M | No record is saved without source_type, jurisdiction and status (DB refuses `unknown`). |
| FR-G3 | Default retrieval filter: jurisdiction Egypt, source_type legislation or case law, status in force | M | A query never returns the Gaza text or a not-yet-in-force article in the main list. |
| FR-G4 | Show not-yet-in-force provisions and doctrine in separate, clearly labelled sections, with the effective date for the former | M | The new Criminal Procedure Code appears only under a label such as Not yet in force (effective 1 Oct 2027, to be verified). |
| FR-G5 | Retrieve candidate provisions from the case facts (deterministic hybrid search + RRF + exact article lookup, no generative LLM) and return top-K with text, source, status and score. The screen states that relevance is not applicability. | M | Each candidate shows its full text and source. |
| FR-G6 | The lawyer accepts or rejects each candidate with a checkbox; the accepted set is stored with the run | M | Analysis can start only with the accepted set (or explicit opt-out `skip_legal = true`). |
| FR-G7 | Store each retrieval run (query facts, candidates, scores, accepted set) | M | A past retrieval can be reopened. |
| FR-G8 | Article numbers and legal text shown anywhere in the UI come only from the legal library | M | A test that asks for a nonexistent article gets a not-found answer. |

### 7.8 Text-layer quality check *(Deferred — Should / post-defense; supports FR-B3)*

Arabic PDFs often have a text layer that extracts reversed, broken or in presentation forms. For the defense MVP, **every page goes through OCR** (Architecture AD-12), removing fragile threshold heuristics and Vercel PDF utility limits (R-01). After the defense, this check can be added as a cost optimization:
- Sample the pages of each file and compute simple measures: share of Arabic-block characters, presence of Arabic presentation-form characters (U+FE70 to U+FEFF), and average word length.
- If the measures fall outside agreed thresholds, treat the page as having no usable text layer and send it to OCR.

### 7.9 On-demand analysis (module H, workflow WF-04)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-H1 | Analysis starts only when the lawyer asks. Inputs: selected files, accepted legal sources, optional ticked notes, analysis type. | M | No analysis runs after upload or after retrieval without a click. |
| FR-H2 | Output sections for criminal cases: facts summary; parties and roles; charges and candidate articles; contradictions between documents and witness statements; potential defense points (for lawyer review, not legal advice); missing evidence or information; follow-up questions. Each point carries citations and is labelled explicit-in-source or inference. | M | Every section follows the expected structure; every point has citations or is flagged. |
| FR-H3 | Store each run with inputs, model ID, prompt version, status, result, duration and cost estimate | M | The run record contains all listed fields. |
| FR-H4 | Every run is a new version; previous results are never overwritten | M | The history shows all runs and reopens any of them. |
| FR-H5 | Re-run with modified inputs | S | A modified selection creates a new run. |

### 7.10 Ask the case (module I, workflow WF-05)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-I1 | A question box over the selected files (and accepted legal sources if chosen), implemented as the sole AI Agent workflow with read-only run-scoped tools and validated citations. When the answer is not in the selected files, the system says so. | S | Questions with no supporting passage return a not-found answer, not a guess. |
| FR-I2 | Save the conversation per case with the file list used for each answer | S | Reopening a case shows earlier questions. |

### 7.11 Notes, export and history (modules J and K)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-J1 | Simple case notes, stored separately from documents and AI output; a note can be ticked for an analysis run | S | Unticked notes never appear in a run. |
| FR-K1 | Copy summary, timeline or analysis as text with references preserved | S | Pasted text keeps file name and page for each reference. |
| FR-K2 | Run history with timestamps for every summary, timeline, retrieval, analysis and question | M | Runs appear in order with their inputs. |

### 7.12 Error handling and watchdog (module L, workflows WF-06 and WF-07)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| FR-L1 | Two-tier retry (HTTP Retry On Fail for transient blips; WF-06 global error workflow resolving the run or document by `n8n_execution_id`, classifying temporary vs. permanent, retrying temporary errors up to 3 times with 30/60/120s backoff) plus WF-07 Watchdog (every 5 minutes) for stuck queued/running runs and pending/processing files | M | A forced failure (via webhook) produces a Failed status and a message, with no duplicate records after retry; stuck runs/files are marked Failed automatically. |
| FR-L2 | Logs avoid copying case text; they keep IDs, status and error type | M | A log review finds no document text. |

## 8. Legal corpus requirements

The quality of the legal library decides the quality of the retrieval. Start WF-00 with a small, manually verified subset of Penal Code and Criminal Procedure articles sufficient for the demo scenario, verify golden-set retrieval, and then expand.

**Important legal status finding.** Law No. 174 of 2025 (the new Criminal Procedure Code) was issued on 12 November 2025 and repeals Law No. 150 of 1950. It was originally to take effect on 1 October 2026. On 30 September 2026 the House of Representatives approved a bill moving the start date to 1 October 2027. Based on this, the old Code (Law 150 of 1950) is the code in force today. The team must verify publication of the postponement in the Official Gazette and the transitional provisions with the lawyer. The library therefore stores a status and an effective date for every record, and retrieval filters on them.

### 8.1 Inventory and treatment (as of 3 December 2026)

| File | Pages / type | Treatment |
|---|---|---|
| `Egypt - 1937 Penal Code (as amended).pdf` | 22, text layer | **Verify.** A complete Arabic Penal Code is much longer than 22 pages, and the file name is English. Needed: the full Arabic text of the Penal Code (Law 58 of 1937, as amended). Open item O1. |
| `Egypt+Criminal+Procedure+Code+Arabic.pdf` | 85, text layer | **Verify** it is Law 150 of 1950 and up to which amendment. This is the procedural code in force. Open item O2. |
| Law 174 of 2025, text version | 139, text layer | Keep. Status: not yet in force (effective 1 Oct 2027, to be verified). |
| Law 174 of 2025, scanned version | 137, scanned | Duplicate. Keep as reference only; do not index twice. |
| `Palestine-Penal-Code-Gaza-Egyptian-1939-Arabic.pdf` | 84 | **Exclude.** Gaza (Palestine) penal code, not Egyptian law. Similar article numbers would pollute retrieval (decision D20). |
| Textbook: Penal Code, General Part (Dr. Raafat Abdel Fattah Halawa) | 472, scanned | Doctrine (`source_type = doctrine`). Lowest priority for OCR. Shown separately, not as authority. Commercial use needs a license. |
| Penal Code lecture 1 | 27, text layer | Doctrine. Same treatment as the textbook. |
| `016114.pdf` | 46, scanned | Unidentified. Deferred by the team (O3). |
| Cassation rulings and precedents | not in the folder | The team states that it has them; they have not yet been located. Highest priority missing source (O4). |

### 8.2 Chunking rules
- Legislation: one chunk per article, with law name, number and year, article number, status and effective date.
- Cassation rulings: one chunk per ruling or per extracted principle, with appeal number, judicial year, date and the principle text where available.
- Doctrine: chunks by heading or section, labelled as commentary.
- Chunk text is kept exactly as extracted, so an excerpt can always be compared with the original page.

## 9. AI and automation requirements

- **Structured outputs.** Each generative task has a fixed JSON structure validated in a Code node (required fields, types, enums; DB enums as final guard).
- **Citations by ID only.** The model may cite only chunk IDs supplied in its context. The validator in FR-F2 enforces it.
- **Separate tasks.** Summary (WF-02A), timeline (WF-02B), retrieval (WF-03, deterministic without generative LLM), analysis (WF-04), and ask (WF-05, sole AI Agent) are separate runs so a failure in one does not hide the others.
- **Arabic first.** All extraction, summaries and analyses are in Arabic. Prompts are versioned and stored with each run.
- **Handwriting policy (D13).** We attempt OCR on handwritten pages, flag the page as low confidence, and do not rely on it silently. Events derived from flagged pages are flagged.
- **Replaceable providers.** OCR, LLM and embedding providers sit behind sub-workflows (SW-02, SW-04, SW-05) so they can be swapped without redesigning the system.
- **Provider choice by benchmark.** Before committing to an OCR provider, we test 2 to 3 candidates on about 10 pages (typed, scanned with stamps, handwritten) and verify digital-page quality plus URL/page-range support.
- **Asynchronous pattern (D12).** The interface calls Express, which validates the request and answers immediately with a `run_id`. n8n works in the background and writes status to Supabase. The interface follows status through Supabase Realtime.

## 10. Non-functional requirements

| Area | Requirement |
|---|---|
| Security | Row-level security enabled on every table and tested with two users. The Supabase service-role key is never shipped to the browser; it lives only in n8n and Express. n8n webhooks are protected by Header Auth (shared secret) and their URL is never exposed to the browser. Original files live only in private storage, opened via short-lived signed links. Workflow JSON exported to a private Git repository after removing pinned/static data and scanned for secrets before each commit. |
| Privacy | Demo and development use fictional or anonymized case files only. Real client data is never sent to free tiers. For the demo, a prepaid paid tier is recommended as insurance against rate limits. A privacy and data-protection review (including Egypt's personal data protection law) is planned after the defense. |
| Performance | Designed for cases of up to about 500 pages with single-batch-per-execution processing; tested at about 100 pages. Stated that way at the defense. The interface stays responsive during processing. |
| Reliability | Two-tier retries for temporary failures; failed batches do not lose finished batches; WF-07 Watchdog cleans up stuck runs/files; status always visible. |
| Localization | Arabic and English interface with right-to-left support; legal content in Arabic; mixed Arabic and English text displays correctly. |
| Cost | Near-zero budget. OCR is paid per page and is inexpensive (e.g. Mistral list price ~$4 per 1,000 pages ≈ $0.40 per 100-page case; confirmed after O6 benchmark). LLM use runs on the team's own API keys. |
| Maintainability | One owner per workflow for saving changes; workflow JSON in Git after each significant change; credential names documented without values. |

## 11. Architecture overview

Full detail is in `Mashoora_Architecture_v1.1.md`. Components:
- **Web app (React on Vercel):** Cases, upload, checklist, summary, timeline, retrieval review, analysis, ask the case, PDF viewer with page jump.
- **Express API (thin, on Vercel):** Verify user token and case ownership, validate selected IDs, call `create_run`, trigger n8n with IDs only and shared secret, return `run_id`, issue signed links.
- **Orchestration (n8n Cloud):** 9 workflows (WF-00 to WF-07) + 5 sub-workflows (SW-01 to SW-05), output validation, citation validation, error handling, watchdog.
- **Data and auth (Supabase):** Auth, PostgreSQL with RLS, private storage, pgvector, Realtime.
- **OCR, LLM and embeddings:** Chosen after O6/O7 benchmarks behind SW-02, SW-04, SW-05.

## 12. Workflow inventory

9 workflows (WF-00 to WF-07, with WF-02 split into WF-02A and WF-02B) plus 5 shared sub-workflows (SW-01 bootstrap, SW-02 model call, SW-03 citations, SW-04 embed, SW-05 OCR batch).

| ID | Name | Purpose | Trigger & main input / output |
|---|---|---|---|
| WF-00 | Corpus ingestion | Prepare the legal library one file at a time (start with small verified demo corpus): OCR, split, tag metadata, embed | Manual per file. Output: `legal_sources` with embeddings |
| WF-01 | Document ingestion | Single batch per execution (self-chaining), OCR every page via SW-05, store pages & chunks, set status | Webhook `{document_id}` (or `{document_id, next_page}`). Output: `document_pages`, `document_chunks`, quality flags |
| WF-02A | Summary | Extract overview, parties, charges, dates/places/amounts with validated citations | Webhook `{run_id}` (reads frozen chunks via SW-01). Output: `case_summaries`, `summary_claims`, `citations` |
| WF-02B | Timeline | Extract chronological events, normalize dates, detect conflicts, link detention renewals | Webhook `{run_id}` (reads frozen chunks via SW-01). Output: `case_events`, `citations` |
| WF-03 | Legal retrieval | Deterministic hybrid search (embeddings + keyword + RRF + exact article lookup; **no generative LLM**) | Webhook `{run_id}`. Output: ranked `run_legal_candidates` by bucket |
| WF-04 | On-demand analysis | Run structured 7-section defense analysis on selected files, accepted sources and ticked notes | Webhook `{run_id}`. Output: `analysis_items`, `citations` |
| WF-05 | Ask the case | Sole **AI Agent** workflow (read-only run-scoped tools) answering questions over selected files | Webhook `{run_id}`. Output: `chat_messages`, `citations` |
| WF-06 | Error handling and retry | Resolve failed execution by `n8n_execution_id`, classify error, update status, backoff retry (30/60/120s) | Error Trigger (real webhook executions). Output: status & retry |
| WF-07 | Watchdog | Detect and fail runs stuck in `queued`/`running` and files stuck in `pending`/`processing` | Schedule Trigger (every 5 min). Calls `fail_stale_runs` & `fail_stale_documents` |

## 13. Data model overview

Synced with `Mashoora_schema_v1.2.sql` (0001) and `0002_workflow_review_updates.sql` (0002).

| Table | Notes |
|---|---|
| `profiles`, `cases` | User profile (language preference) and cases with active/archived status |
| `case_documents` | File metadata, SHA-256 fingerprint, status, page counters, `n8n_execution_id`, `heartbeat_at` |
| `document_pages` | Text per page, extraction method, OCR confidence, quality/handwriting flags |
| `document_chunks` | Chunk text (never crosses a page), normalized Arabic FTS vector, `vector(1536)` embedding |
| `legal_source_files`, `legal_sources` | Corpus file inventory (with treatment: index/reference_only/exclude) and searchable records with status, effective dates, FTS, and `vector(1536)` embedding |
| `runs`, `run_results` | Unified run table for all 5 task types (`summary`, `timeline`, `retrieval`, `analysis`, `ask`) with state machine, `n8n_execution_id`, `heartbeat_at`, model/prompt version, tokens, cost; validated JSON stored separately in `run_results` |
| `run_documents`, `run_notes`, `run_legal_sources` | Frozen per-run input selections (immutable once the run leaves `queued`) |
| `run_legal_candidates` | Ranked retrieval candidates per bucket (`main`, `not_yet_in_force`, `doctrine`) with lawyer `accepted` checkbox |
| `case_summaries`, `summary_claims` | Versioned summaries and structured claims (overview, facts, parties, charges, dates, places, amounts) with lawyer edits kept separate |
| `case_events` | Chronological events with type, date, precision, `parent_event_id` (detention renewals), `conflict_group`, review status and flags |
| `analysis_items` | Structured 7-section analysis items labelled `explicit` or `inference` |
| `chat_messages` | Ask the case questions and answers (with `not_found` flag) |
| `citations` | Unified citation table for events, summary claims, analysis items and chat messages; page number and file name filled and verified by DB trigger |
| `case_notes`, `audit_events` | Soft-deleted lawyer notes and lightweight audit trail (plus `run_history` view) |

## 14. Plan to the defense (2 to 7 December 2026)

| Day | Goal |
|---|---|
| Wed 2 Dec | Decisions locked. Design docs (PRD, User Flow, Architecture, Schema v1.2) completed. |
| Thu 3 Dec | Lock O6 and O7. Run Schema v1.2 + Migration 0002 on Supabase with two-user RLS test. Build WF-01 (single batch, OCR all pages) and start WF-00 on small verified demo corpus. Web app: sign in, cases, upload. |
| Fri 4 Dec | WF-02A (summary) and WF-02B (timeline) in parallel with `validate_citations`. PDF viewer opens cited page. |
| Sat 5 Dec | Checklist, WF-03 retrieval (no LLM) with review, WF-04 analysis, WF-06/WF-07. WF-05 (Ask the case AI Agent) if time allows. End-to-end integration. |
| Sun 6 Dec | **Feature freeze at noon.** Run Testing Plan, fix bugs, rehearse, record backup demo, finish workflow docs as workflows complete. |
| Mon 7 Dec | Defense. |

**Ownership.** Mohamed owns documentation. All six members build workflows together, with one named owner per workflow who saves changes (decision D22). Owner names are to be filled in (O13).

## 15. Demo and evaluation plan

The instructor evaluates all aspects, the defense is a live demo, and it may last more than 30 minutes. The criteria were not available when this was written (O9).
- **Proposed structure (about 35 minutes):** problem 5, architecture 3, live demo 15, workflow walkthrough on the n8n canvas 7, tests, limits and roadmap 5.
- **Demo data:** the case is processed before the session. Live processing is shown on a short file of 2 to 3 pages. Fictional or anonymized case with deliberate contradictions.
- **Backup:** a recorded full run on 6 December, and a prepaid API tier arranged to avoid rate limits.
- **Show in the workflows:** WF-05 AI Agent node, shared sub-workflows (SW-01 to SW-05), the citation validator (SW-03), WF-06 error workflow + retries, and WF-07 watchdog.
- **Prepared answer to why not just use ChatGPT:** page-level citations, per-run file control, persistent case workspace, and a status-aware Egyptian criminal library.

## 16. After the defense (roadmap)

- 5 to 10 more lawyer interviews to test the pain point and pricing.
- Firms and offices as customers: multiple users, roles, shared cases, billing by lawyer or by office.
- Lawyer-added legal sources; larger Cassation coverage; additional special laws.
- Automatic PDF text-layer quality check (FR-B3, §7.8) as a cost optimization; load test at 500+ pages; improved handwriting handling.
- Exact highlighting in the viewer; PDF and Word export templates; full audit log.
- Privacy and data-protection review, data-residency options, and licensing of any published books in the library.

## 17. Decision log

| ID | Decision |
|---|---|
| D1 | Graduation project for the n8n program, defended on 7 December 2026. May continue as a startup afterward. |
| D2 | MVP covers criminal law only; one user type, the lawyer. |
| D3 | Stack: n8n Cloud, Supabase (Auth, PostgreSQL, storage, pgvector), React, thin Express backend; web hosting on Vercel. |
| D4 | Interface in Arabic and English; legal content and extraction in Arabic. |
| D5 | No exact highlighting. Open the right page and show the excerpt. |
| D6 | Legal corpus is always searchable; case files are chosen per run with the checklist. |
| D7 | Each run stores the files, sources, model and prompt version used. |
| D8 | Demo on a case of about 100 pages (or less); design supports up to 500. |
| D9 | Payment, firms and roles come after the defense. |
| D10 | Review model B: automatic flags for doubtful items only. |
| D11 | Lawyer accepts or rejects suggested legal sources with a checkbox before analysis. |
| D12 | n8n Cloud; asynchronous pattern with `run_id` and Supabase Realtime. |
| D13 | Handwriting: attempt and flag low confidence; never rely on it silently. |
| D14 | Thin Express backend on Vercel: token check, ownership check, n8n call with IDs only; webhooks protected by a shared secret. |
| D15 | Near-zero budget: OCR provider after benchmark; LLM on own keys with fictional data; prepaid tier before the demo. |
| D16 | Defense is a live demo of 30 minutes or more with full evaluation; backup video and pre-processed case. |
| D17 | Six-role team split agreed; Mohamed owns documentation. |
| D18 | Every legal source has `source_type`, `status`, `effective_from` and `jurisdiction`. |
| D19 | Retrieval defaults to legislation and case law in force; doctrine and not-yet-in-force texts appear labelled and separate. |
| D20 | Exclude the Gaza penal code file; use the text version of Law 174 of 2025. |
| D21 | Ask the case is included as a Should feature (sole AI Agent workflow). |
| D22 | One owner per workflow for saving; export workflow JSON to Git after each significant change. |

## 18. Open items

| ID | Item | Owner | Needed by |
|---|---|---|---|
| O1 | Confirm the 22-page Penal Code file is complete Arabic text; otherwise find the full Arabic Penal Code | Mohamed | Before WF-00 (3 Dec) |
| O2 | Confirm the 85-page file is Law 150 of 1950 and its amendment date | Team / lawyer | 3 Dec |
| O3 | Identify `016114.pdf` (deferred by the team) | Team | When time allows |
| O4 | Locate the Cassation rulings: count, format, source | Mohamed | 3 Dec |
| O5 | Real anonymized demo case, or approval of the fictional scenario. Ten sample pages for the OCR benchmark. | Team | 3 Dec |
| O6 | OCR provider decision after benchmark (verify digital-page quality + URL/page-range support) | Team | 3 Dec (overdue) |
| O7 | LLM and embedding provider, API keys and prepaid balance (confirm 1536 vector dim) | Team | 3 Dec (overdue) |
| O8 | Verify gazette publication of the postponement of Law 174 of 2025 and its transitional provisions with the lawyer | Team / lawyer | 4 Dec |
| O9 | Obtain the instructor's evaluation criteria | Team | 3 Dec |
| O10 | *(Deferred with FR-B3)* Text-layer quality check on corpus files | WF-00 owner | Post-defense |
| O11 | A 30-minute session with the lawyer for feedback and 5 to 10 golden questions | Team | 3 to 4 Dec |
| O12 | Confirm file size and page limits; confirm that Hijri dates are not needed | Team / lawyer | 3 Dec |
| O13 | Name one owner for each workflow (WF-00 to WF-07) | Team | 3 Dec (overdue) |

## 19. MVP acceptance checklist

- A user can sign in, create a case and upload supported files.
- Files are private; another user cannot read them.
- Every file shows a processing status; low-quality and handwritten pages are flagged.
- Extracted text is linked to page numbers and stored in chunks.
- Summary and timeline use only the files the lawyer ticked; the canary test passes.
- Every event and material summary claim has a valid citation or is flagged.
- A citation opens the correct file and page and shows the excerpt.
- Contradictions are shown for review, not merged.
- Legal retrieval shows text, source, status and effective date; not-yet-in-force and doctrine items are labelled.
- The lawyer can accept or reject each legal source.
- Analysis runs only on request and uses only selected files, accepted sources and ticked notes.
- Each run stores inputs, model, prompt version and result.
- Errors are traceable, retries do not create duplicates, and stuck runs/files are cleared by WF-07 Watchdog.
- The end-to-end live demo works, and a recorded backup exists.

## Appendix A. References

- Library of Congress, Global Legal Monitor, Egypt: President Ratifies New Code of Criminal Procedures (17 December 2025): https://www.loc.gov/item/global-legal-monitor/2025-12-17/egypt-president-ratifies-new-code-of-criminal-procedures/
- Ahram Online, Egypt parliament approves one-year delay to Criminal Procedure Law (30 September 2026): https://english.ahram.org.eg/News/577897.aspx
- Daily News Egypt, Egyptian parliament delays Criminal Procedure Law to 2027 (30 September 2026): https://www.dailynewsegypt.com/2026/09/30/egyptian-parliament-delays-criminal-procedure-law-to-2027-to-finalise-digital-and-institutional-preparations/
- Manshurat, Law 174 of 2025 record: https://manshurat.org/node/76615
- Project brief: `Mashoora_ai_Project_Documentation_EN.md`, version 1.0, 19 November 2026.
