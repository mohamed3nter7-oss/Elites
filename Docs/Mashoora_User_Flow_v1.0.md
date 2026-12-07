# Mashoora.ai — User Flow

Version 1.0 (draft for team review) · 2 December 2026 · Owner: Mohamed (documentation lead) · Based on PRD v1.0 and DB schema v1.2

## 1. Purpose and how to read this document

This document describes, step by step, what the lawyer does in Mashoora.ai and what the system does in response. It fixes behaviour, not visual design: the web app and UI/UX are vibe-coded, so these flows are the contract that the generated screens must follow and that the Testing Plan will check.

- **UF-xx** = a user flow. **S-xx** = a screen or panel. A step is referenced as UF-03.4 (flow 3, step 4).
- Every flow lists the PRD requirements it covers (for example FR-B3) and the workflow that does the background work (WF-01 to WF-06).
- Priority codes follow the PRD: **M** must work in the defense demo, **S** should, **C** later.
- Anything marked **Proposed** is our recommendation and needs the team or the lawyer to confirm it (Section 9).
- The interface is Arabic (right-to-left) or English, chosen by the user. Documents, summaries, timelines and analyses are always Arabic.

## 2. Actors and who does what

| Actor | Role in the flows |
|---|---|
| Lawyer | The only user. Creates cases, uploads files, ticks files and legal sources, reviews results, starts every AI task. |
| Web app (React) | Screens, file upload to private storage, live status through Supabase Realtime, document viewer. |
| Express (thin backend) | Verifies the user token and case ownership, validates selected IDs, creates the run, calls n8n with an ID and a shared secret, issues short-lived signed links. |
| n8n workflows | All processing and AI work (WF-00 to WF-06). Reads only what the run is allowed to see. |
| Supabase | Auth, database with row-level security, private storage, Realtime. |

**The pattern behind every AI task (D12):** the lawyer ticks files and clicks start → the web app calls Express → Express checks and creates a run, answers at once with a run_id → n8n works in the background and writes status → the web app follows the status live and shows the result. No screen waits on a long request.

## 3. Rules every screen must follow

1. **The lawyer decides.** The AI suggests; the lawyer ticks, confirms, rejects and starts. Nothing AI-related runs automatically after an upload or after a retrieval (FR-H1).
2. **Opt-in files.** A file enters a task only if the lawyer ticked it for that run. New uploads are never ticked by themselves (FR-C3).
3. **Every claim has a source or a flag.** A summary claim, event or analysis point shows citation chips, or an **Unsupported – needs review** badge. Nothing is shown without one or the other (FR-D3).
4. **Never invent.** Article numbers, legal text, file names and page numbers shown anywhere come only from our records (FR-G8).
5. **Relevance is not applicability.** Retrieved legal provisions are candidates. The screen says so, and only the lawyer's accepted set goes forward.
6. **Layers stay apart.** Original documents, extracted text, lawyer notes and AI output are shown and labelled separately. Lawyer edits never overwrite the AI version.
7. **Every run is a new version.** Results are never overwritten; earlier runs stay openable with the exact files used (FR-H4, FR-E7).
8. **Status is always visible.** Every file and every run shows its current state and, when it fails, a readable message.

## 4. Journey overview

The normal path of a case, from first login to analysis:

1. Sign in → 2. Create a case → 3. Upload files and wait for processing → 4. Tick files → 5. Generate summary and facts → 6. Generate timeline → 7. Review flags, follow citations to the source → 8. Retrieve legal provisions and accept or reject each → 9. Run the analysis → 10. (Optional) Ask the case and keep notes → 11. Reopen any past run from the history.

| Flow | Name | Priority | Workflow | Main requirements |
|---|---|---|---|---|
| UF-01 | Sign up, sign in, sign out, language | M | – | FR-A1, FR-A4 |
| UF-02 | Create and manage cases | M | – | FR-A2, FR-A3 |
| UF-03 | Upload and process documents | M | WF-01 | FR-B1 to FR-B8 |
| UF-04 | Select files (checklist before every run) | M | – | FR-C1 to FR-C6 |
| UF-05 | Summary and facts | M | WF-02 | FR-D1 to FR-D5 |
| UF-06 | Timeline | M | WF-02 | FR-E1 to FR-E7 |
| UF-07 | Open a citation (source viewer) | M | – | FR-F1 to FR-F4 |
| UF-08 | Legal retrieval and review | M | WF-03 (WF-00 prepares the library) | FR-G1 to FR-G8 |
| UF-09 | On-demand analysis | M | WF-04 | FR-H1 to FR-H5 |
| UF-10 | Ask the case | S | WF-05 | FR-I1, FR-I2 |
| UF-11 | Notes | S | – | FR-J1 |
| UF-12 | Run history and copy | M (history), S (copy) | – | FR-K1, FR-K2 |
| UF-13 | Errors, retry and stuck runs | M | WF-06 | FR-L1, FR-L2, FR-B7 |

## 5. Screen inventory

| ID | Screen or panel | Used in |
|---|---|---|
| S-01 | Sign in / Sign up | UF-01 |
| S-02 | Cases list (with archived filter) and New case form | UF-02 |
| S-03 | Case workspace with tabs: Files, Summary, Timeline, Legal, Analysis, Ask, Notes, History | all |
| S-04 | Upload panel (inside the Files tab) | UF-03 |
| S-05 | File checklist (opens before every run) | UF-04 |
| S-06 | Summary view | UF-05 |
| S-07 | Timeline view | UF-06 |
| S-08 | Document viewer: cited page and excerpt | UF-07 |
| S-09 | Legal source card | UF-07, UF-08 |
| S-10 | Legal retrieval review (three sections) and article look-up | UF-08 |
| S-11 | Analysis view | UF-09 |
| S-12 | Ask the case | UF-10 |
| S-13 | Notes | UF-11 |
| S-14 | Run history | UF-12 |

The header of every screen has the language switch (Arabic / English) and sign out.

## 6. Detailed flows

### UF-01 Sign up, sign in, sign out, language (M)

**Goal:** only a signed-in lawyer reaches any case page or file link.

**Main path**

1. Lawyer opens the app → S-01. A visitor who is not signed in sees only this screen.
2. Lawyer signs up (name, email, password) or signs in.
3. System creates the session and the profile, and opens S-02.
4. Lawyer switches the interface language in the header. System changes interface text and direction (right-to-left for Arabic) and remembers the choice in the profile. Documents and AI output stay in Arabic.
5. Lawyer signs out. System ends the session and returns to S-01.

**Alternatives and errors**

- Wrong password or unknown email → clear message, no detail about which one was wrong.
- Session expired while working → the app returns to S-01; after sign in it returns to the page the lawyer was on.
- A direct link to a case or a file opened while signed out → S-01, never the content.

**Covers:** FR-A1, FR-A4.

### UF-02 Create and manage cases (M)

**Main path**

1. S-02 shows the lawyer's cases (title, case number, court, created date, number of files). An empty state invites the lawyer to create the first case.
2. Lawyer clicks **New case** and enters a title (required), and optionally case number and court.
3. System creates the case and opens its workspace (S-03) with empty tabs.
4. Lawyer can open any case from the list, or **archive** it. Archived cases move to the archived filter and stay readable, but no new run can start on them (Proposed). Lawyer can unarchive.

**Alternatives and errors**

- Empty title → the form shows what is missing.
- A lawyer never sees another lawyer's cases, even by changing the address or calling the API.

**Covers:** FR-A2, FR-A3.

### UF-03 Upload and process documents (M)

**Goal:** turn PDFs and images into page-by-page text the system can cite.

**Preconditions:** an active case is open (S-03, Files tab).

**Main path**

1. Lawyer opens the upload panel (S-04) and chooses or drags one or more files: PDF, JPG, JPEG or PNG.
2. Web app checks type and size at once and shows problems before uploading. Express checks again and confirms the case belongs to the user (FR-B1). Proposed limits: 50 MB and 500 pages per file.
3. The web app uploads each original to private storage. Originals are never public.
4. System registers the file with status **Pending** and computes a fingerprint (S). If an identical file already exists in the case, the lawyer sees a duplicate warning and can keep or cancel (S).
5. System starts WF-01. The file row changes to **Processing** and shows progress, for example 34 of 100 pages.
6. WF-01 works through the pages in batches. For each page it uses the PDF text layer if it is reliable, otherwise OCR; garbled text layers are detected automatically and sent to OCR (FR-B3). Each finished batch is saved at once.
7. Pages with low OCR confidence or handwriting are flagged. The file row shows the number of flagged pages.
8. When all pages are done the file shows one final state:
   - **Ready** – every page is usable.
   - **Needs Review** – ready, but some pages are flagged (low confidence or handwriting). The file can still be used.
   - **Failed** – with a readable message and a **Retry** button.
9. At any time after upload the lawyer can open the original file (UF-07) through a short-lived signed link.

**Alternatives and errors**

- Wrong type, too large, too many pages, or a case that is not the user's → rejected with a clear message; nothing is stored.
- A later batch fails → finished pages are kept, the file shows Failed with how many pages are ready; Retry processes only what is missing and creates no duplicates (FR-B6, FR-B7).
- The lawyer closes the browser during processing → processing continues; on return the file shows its current state.
- A direct storage address without a valid signed link → error (FR-B2).

**Covers:** FR-B1 to FR-B8. **Workflow:** WF-01.

### UF-04 Select files: the checklist before every run (M)

**Goal:** the lawyer decides exactly which files the AI may see in each task. This is the control that makes Mashoora different from uploading to a general chatbot.

**When it appears:** every time the lawyer starts a summary, a timeline, an analysis or a question. Legal retrieval starts from a summary, or from files when the lawyer chooses (UF-08).

**Main path**

1. Lawyer clicks the action (for example **Generate timeline**). System opens S-05.
2. S-05 lists the case files: name, type, page count, status, flagged pages. Only files that are **Ready** or **Needs Review** can be ticked. Pending, Processing and Failed files are shown greyed out with the reason.
3. Controls: **Select all**, **Clear all**, and a live count of selected files. The start button stays disabled at zero files.
4. Files uploaded since the last run carry a **New** label and are **not ticked** (FR-C3). Proposed: the other boxes are pre-filled with the selection of the last run of the same kind, and the lawyer can change them.
5. Lawyer confirms. System sends the case and the chosen file IDs to Express. Express checks that every file belongs to the case and to the user and rejects anything foreign before n8n is called (FR-C4).
6. System creates the run and saves the exact list of files with it. From then on the list cannot change (FR-C2, FR-C6).
7. The workflow can only read the files in that list; unselected files never enter the model context (FR-C5).

**Alternatives and errors**

- A file becomes unavailable between ticking and starting → the start is refused with a message naming the file.
- The lawyer cancels the checklist → nothing is created.

**Covers:** FR-C1 to FR-C6.

### UF-05 Summary and facts (M)

**Goal:** a reviewable summary and the extracted facts of the case, each traceable to its source.

**Main path**

1. Lawyer opens the Summary tab and clicks **Generate summary**.
2. UF-04 (checklist) runs. The lawyer confirms.
3. System shows the run as **Queued**, then **Running** with a progress bar. Large cases are summarised in stages (per batch, then merged) without the lawyer doing anything (FR-D1).
4. On success S-06 shows:
   - the **overview**;
   - **parties and roles**: accused, victim, witness, arresting officer, prosecutor, other;
   - **charges and cited articles**;
   - **key dates, places and amounts**.
5. Every claim has citation chips (file and page). A chip click opens the source (UF-07). A claim without a valid citation shows **Unsupported – needs review**. Claims drawn from low-quality or handwritten pages show a matching flag.
6. The lawyer can edit a claim or the overview (S). The edit is saved apart from the AI text, and the AI version stays available.
7. Generating again creates a new version. The version list shows each version with the files it used.

**Alternatives and errors**

- The model returns malformed output → the system retries once; if it fails again the run shows **Failed** with a message and nothing broken reaches the screen (FR-D4).
- A run fails → Retry (UF-13).

**Covers:** FR-D1 to FR-D5. **Workflow:** WF-02.

### UF-06 Timeline (M)

**Goal:** a chronological reconstruction of the case in which every event can be verified.

**Main path**

1. Lawyer opens the Timeline tab and clicks **Generate timeline**. UF-04 runs, then the run progresses as in UF-05.
2. S-07 shows all events at once, in date order. Events with an unknown date appear in a separate group at the end. All events are shown as **AI-extracted**; the lawyer is not forced to approve each one (review model B).
3. Each event card shows: title, date and its precision (exact, month, year, approximate), event type, description, citation chips and review status.
4. Event types for criminal cases: incident, arrest, search, police report, prosecution interrogation, detention order, detention renewal, referral, hearing, forensic report, other. Detention orders and their renewals are shown as linked events, with dates and durations when stated.
5. The system flags doubtful events automatically with a **Needs review** badge and the reason: no valid citation, conflicting date, low OCR quality, handwritten source page, ambiguous date.
6. When two documents give different dates or accounts for the same event, the cards appear **side by side** with both citations and a conflict marker. They are never merged silently (FR-E3).
7. Lawyer can confirm or reject an event (S). Rejected events are hidden by default; a **Show rejected** toggle brings them back and they can be restored.
8. Lawyer can filter by event type and by flagged status.
9. Generating again creates a new timeline run. The history keeps previous timelines with their file lists.

**Alternatives and errors**

- Dates written in different formats, including Arabic-Indic numerals, are normalised; if a date cannot be read, the event goes to the unknown-date group with an ambiguous-date flag.
- Failure → UF-13.

**Covers:** FR-E1 to FR-E7. **Workflow:** WF-02.

### UF-07 Open a citation: the source viewer (M)

**Goal:** the lawyer verifies any statement in seconds.

**Main path (document citation)**

1. Lawyer clicks a citation chip anywhere (summary, timeline, analysis, answer, notes).
2. The web app asks Express for a short-lived signed link. Express checks that the signed-in lawyer owns the file (FR-F3).
3. S-08 opens on the cited page of the original file and shows the **original excerpt** beside it. There is no exact highlighting in this release (D5).
4. If the page was flagged (low OCR confidence or handwriting), S-08 shows a visible warning so the lawyer reads the original, not only the extracted text.

**Main path (legal citation)**

1. Lawyer clicks a legal citation chip.
2. S-09 opens the source card: law, article, full text, source file and page, legal status and effective date. The card shows data only from the legal library record (FR-F4).

**Alternatives and errors**

- Another user opens the same link → denied (FR-F3).
- The signed link expired → the viewer asks for a fresh one automatically.
- A citation that failed validation is never shown as a working chip; its claim carries the Unsupported flag instead (FR-F2).

**Covers:** FR-F1 to FR-F4.

### UF-08 Legal retrieval and review (M)

**Goal:** find candidate provisions and Cassation principles for the case facts, and let the lawyer decide which ones to rely on.

**Main path**

1. Lawyer opens the Legal tab and clicks **Find legal provisions**. Proposed: the retrieval starts from the latest summary, with a version picker. The lawyer can instead start from selected files through the checklist.
2. System runs WF-03. The run shows progress as in UF-05.
3. S-10 shows the candidates in three separate sections:
   - **In force** (main list): Egyptian legislation and case law with status in force today.
   - **Not yet in force**: for example the new Criminal Procedure Code, labelled with its effective date and the note "to be verified".
   - **Doctrine**: textbooks and lectures, labelled as commentary, not authority.
4. Each candidate shows its full text, source (law, article, file and page), status and score. A banner on the screen says: **relevance is not applicability**.
5. Lawyer accepts or rejects each candidate with a checkbox. Undecided candidates are not accepted. The accepted set is saved with the retrieval run.
6. Lawyer can open any candidate's source card (S-09).
7. Past retrievals can be reopened from the history with their candidates and decisions.

**Article look-up**

- The Legal tab has a box: law and article number. The system returns exactly that article with its text and source, or a clear **not found** answer. It never fills a gap with invented text (FR-G8).

**Alternatives and errors**

- No candidates → the screen says nothing was found and suggests checking the summary.
- Texts from other jurisdictions or repealed texts never appear in the main list.

**Covers:** FR-G1 to FR-G8. **Workflows:** WF-03, with the library prepared by WF-00.

### UF-09 On-demand analysis (M)

**Goal:** a structured analysis of contradictions, weaknesses and missing evidence, started only when the lawyer asks.

**Main path**

1. Lawyer opens the Analysis tab and clicks **New analysis**.
2. Lawyer chooses the analysis type. Proposed: one default type, "criminal defense analysis".
3. UF-04 (checklist) selects the files.
4. A panel lists the **accepted legal sources** from UF-08, all ticked by default, which the lawyer can untick. If there are none, the screen offers **Run retrieval first** or **Continue without legal sources**. The second is an explicit choice by the lawyer.
5. In the same panel the lawyer can tick notes to include (S). Unticked notes never reach the run.
6. An **Inputs summary** shows the counts: files, legal sources, notes. The lawyer clicks **Run analysis**. No analysis starts without this click (FR-H1).
7. The run progresses and S-11 shows the result in these sections: facts summary; parties and roles; charges and candidate articles; contradictions between documents and witness statements; potential defense points; missing evidence or information; follow-up questions.
8. Each point has citations and is labelled **Explicit in source** or **Inference**. Points without a valid citation carry the Unsupported flag. A fixed notice states that defense points are for lawyer review and are not legal advice.
9. Every run is a new version. The lawyer can **re-run with modified inputs** (S): the form opens pre-filled with the previous inputs.

**Alternatives and errors**

- Failure → UF-13.

**Covers:** FR-H1 to FR-H5. **Workflow:** WF-04.

### UF-10 Ask the case (S)

**Main path**

1. Lawyer opens the Ask tab, types a question, and ticks the files (UF-04). Optionally the lawyer includes the accepted legal sources.
2. System runs WF-05. The answer appears with validated citations.
3. If the selected files do not contain the answer, the system says so plainly (**not found in the selected files**) and gives no guess (FR-I1).
4. Each question and answer is saved in the case with the list of files used. Reopening the case shows earlier questions (FR-I2).

**Covers:** FR-I1, FR-I2. **Workflow:** WF-05.

### UF-11 Notes (S)

1. In the Notes tab (or from a file or an event) the lawyer adds a note. Notes are stored apart from documents and from AI output.
2. The lawyer can edit or delete a note. Deleting hides it but keeps any past run that used it valid.
3. Notes are used by the AI only when ticked for an analysis or a question (UF-09, UF-10).

**Covers:** FR-J1.

### UF-12 Run history and copy (M history, S copy)

1. The History tab (S-14) lists every summary, timeline, retrieval, analysis and question in order, with: type, date and time, status, duration, and the **exact files** used.
2. Opening a row shows its result exactly as it was. Details show the model and prompt version.
3. Comparing two runs side by side is not in this release (C); runs are stored so it can come later.
4. **Copy** (S) puts a summary, timeline or analysis on the clipboard as text with references preserved: each reference keeps the file name and page.

**Covers:** FR-K1, FR-K2, FR-H4.

### UF-13 Errors, retry and stuck runs (M)

**What the lawyer sees**

- Every file and run is always in a visible state. A failure shows **Failed** and a readable message, never raw technical text and never case content.
- Temporary failures (for example a busy provider) are retried automatically by the system, up to 3 times with waiting time in between. The message tells the lawyer when a retry is in progress.
- Permanent failures (for example an unreadable file) are not retried automatically. The lawyer sees what to do: replace the file, or retry.
- **Retry** on a failed file or run never creates duplicates: the system clears what the failed attempt wrote and starts clean.
- A run that stops reporting progress is marked failed by the system after a timeout, so the screen never shows a task that is not really running.
- The lawyer can cancel a queued or running task (Proposed, S). Late results from a cancelled task are discarded.

**Covers:** FR-L1, FR-L2, FR-B7. **Workflow:** WF-06.

## 7. States the screens must show

**File states**

| State | Meaning | Lawyer can |
|---|---|---|
| Pending | Registered, not started | Wait |
| Processing | Pages being extracted, progress shown | Wait, open the original |
| Ready | All pages usable | Tick it |
| Needs Review | Usable, some pages flagged | Tick it, open flagged pages |
| Failed | Message shown | Retry |

**Run states**

| State | Shown as | Lawyer can |
|---|---|---|
| Queued | Waiting to start | Cancel (S) |
| Running | Progress bar | Cancel (S), leave the page |
| Succeeded | Result with citations | Read, edit (S), copy (S) |
| Failed | Message and reason | Retry |
| Canceled | Marked as cancelled | Start a new run |

**Review flags on summary claims, events and analysis points**

| Flag | Shown when |
|---|---|
| No citation / Unsupported | The item has no valid citation |
| Conflicting date | Documents disagree about the date or account |
| Low OCR quality | The cited page has low OCR confidence |
| Handwritten source | The cited page is handwritten |
| Ambiguous date | The date could not be read with certainty |

## 8. The defense demo path

The case is processed before the session; only a short file of 2 to 3 pages is processed live. Proposed running order, about 15 minutes of live demo:

1. **UF-01/02** Sign in, open the prepared case. Show the language switch.
2. **UF-03** Show the files with their states and flagged pages; upload the short file live and watch the progress and the final state.
3. **UF-04** Open the checklist: tick a subset of files, point out the New label and that nothing is pre-ticked for new files.
4. **UF-05** Show the summary and parties; click a citation to open the page and excerpt (UF-07).
5. **UF-06** Show the timeline: a flagged event, a conflict side by side, the linked detention sequence.
6. **UF-08** Run retrieval; show the three sections; accept and reject candidates; show the not-yet-in-force label.
7. **UF-09** Run the analysis; show contradictions, defense points and missing evidence with citations.
8. **UF-10** (if time allows) Ask a question that has an answer and one that does not.
9. **UF-12** Open the history to show the exact files used per run.
10. **UF-13** Show a forced failure with its message and retry (supports the n8n workflow walkthrough).

## 9. Assumptions to confirm (Proposed)

| # | Proposal | To confirm with |
|---|---|---|
| P1 | Retrieval starts from the latest summary (with a version picker); starting from files is the alternative. | Team |
| P2 | The checklist pre-fills with the last selection of the same kind; new files are never ticked. | Team, lawyer |
| P3 | An analysis needs at least one accepted legal source, or the lawyer explicitly chooses to continue without. | Lawyer |
| P4 | One analysis type for the demo (criminal defense analysis). Other types come later. | Lawyer |
| P5 | Nothing runs automatically after upload. Summary, timeline, retrieval and analysis each start on a click. | Team |
| P6 | Duplicate upload: warn and let the lawyer keep both or cancel. | Team |
| P7 | While a run of one kind is active in a case, its start button is disabled, to avoid duplicates. | Team |
| P8 | Archived cases are read-only for new runs. | Team |
| P9 | Limits: 50 MB and 500 pages per file. | Team, after the OCR provider is chosen (O12) |
| P10 | Hijri dates are not shown or parsed in this release. | Lawyer (O12) |

## 10. Traceability

| Flow | Requirements | Workflow | Tests to write (Testing Plan) |
|---|---|---|---|
| UF-01 | FR-A1, FR-A4 | – | Signed-out access denied; language switch changes direction only |
| UF-02 | FR-A2, FR-A3 | – | Two-user isolation through UI and API |
| UF-03 | FR-B1 to FR-B8 | WF-01 | Wrong type and oversize rejected; scanned file to OCR; garbled layer to OCR; retry creates no duplicates |
| UF-04 | FR-C1 to FR-C6 | – | Foreign file ID rejected; new upload not ticked; canary-string isolation test |
| UF-05 | FR-D1 to FR-D5 | WF-02 | Every claim has a citation or a flag; malformed output never shown |
| UF-06 | FR-E1 to FR-E7 | WF-02 | Date format test set; conflict shown side by side; detention events linked |
| UF-07 | FR-F1 to FR-F4 | – | Fabricated chunk or excerpt rejected; other user denied |
| UF-08 | FR-G1 to FR-G8 | WF-00, WF-03 | Article look-up; not-yet-in-force label; nonexistent article returns not found |
| UF-09 | FR-H1 to FR-H5 | WF-04 | No run without click; only accepted sources and ticked notes used |
| UF-10 | FR-I1, FR-I2 | WF-05 | Unanswerable question returns not found |
| UF-11 | FR-J1 | – | Unticked notes never appear in a run |
| UF-12 | FR-K1, FR-K2, FR-H4 | – | History lists exact files; copy keeps references |
| UF-13 | FR-L1, FR-L2, FR-B7 | WF-06 | Forced failure shows message; logs contain no case text |

## 11. Next documents

This User Flow feeds the Architecture document (components and the run pattern in Section 2), the DB Design (run, file and flag states in Section 7), and the workflow documents (each UF names its workflow and the states it must write).
