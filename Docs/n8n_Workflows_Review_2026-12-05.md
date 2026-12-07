# Mashoora n8n Workflows: Progress Review & Fix List

**Date:** 5 December 2026
**Instance:** `mashora.app.n8n.cloud`, 16 workflows read (read-only review; nothing was changed in n8n)
**Compared against:** `Docs/WF docs/*`, `mashoora_integration_map_v1_0.md`, Schema v1.2, migrations 0002 and 0003, and `Web/backend/src/lib/n8n.ts`

---

## 1. Current progress at a glance

| Workflow | n8n ID | Built | Active | Blocking problems | Status |
|---|---|---|---|---|---|
| SW-01 Run Bootstrap | `gJx3ZWD5ODAjC69H` | ✅ | n/a (sub) | 1 small (error output not wired) | **~95%** |
| SW-02 Model Call | `MpHCX1pI4Kw0cc0f` | ✅ | n/a (sub) | none (token counts always 0) | **~95%** |
| SW-03 Citations Validator | `dehEFTONbI3GGGcW` | ✅ | n/a (sub) | 6 Postgres nodes have **no credential** | **~85%** |
| SW-04 Embed Batch | `G0bZjdWkRmtnCE1y` | ✅ | n/a (sub) | empty-branch type bug, field-name typo | **~90%** |
| SW-05 OCR Batch | `OwCDnPa6ktTfnzP9` | ✅ | n/a (sub) | **wrong credential** (sends webhook secret to Mistral) | **~80%** |
| WF-00 Corpus Ingestion | `BCt31W99SFIqJvdg` | ⚠️ | ❌ | calls a sub-workflow (**SW-04L**) that does not exist | **~70%** |
| WF-01 Document Ingestion | `xUYtZ4f39hCge9UD` | ✅ | ❌ | 3 leftover disabled nodes, depends on SW-04/SW-05 fixes | **~90%** |
| WF-02A Summary | `9LypiFPrDNRdozul` | ⚠️ | ❌ | placeholder sub-workflow IDs, no credentials, wrong webhook path, loop bug | **~65%** |
| WF-02B Timeline | `WSt02lnoBsdKLVlK` | ⚠️ | ❌ | same as WF-02A, plus the webhook has no credential | **~65%** |
| WF-03 Legal Retrieval | `ujv2fO7VxbWI3Ihu` | ⚠️ | ❌ | **SW-01 gets no run_id**, **Gemini embeddings don't match the corpus's OpenAI embeddings**, wrong credential | **~60%** |
| WF-04 Analysis | `ilgDosOZJLKCk4xH` | ⚠️ | ❌ | placeholder IDs, no credentials, wrong webhook path | **~65%** |
| WF-05 Ask the Case | `iY8rM2Tu6O74T7dg` | ⚠️ | ❌ | **AI Agent prompt expression is corrupted** | **~80%** |
| WF-06 Error Handling | `zMGX0C5PJ8unhT6J` | ✅ | ✅ (old version live) | **not set as Error Workflow anywhere**, so it never fires | **~85%** |
| WF-07 Watchdog | `Jt6Z0uuL1uOFEkUn` | ✅ | ❌ | just needs publishing | **~98%** |
| WF4a Policy Ingestion (in folder) | `xaTdzhCw9oG6YB4r` | ❌ | ❌ | broken copy that WF-00 replaces | **Archive** |
| WF4a Policy Ingestion (root) | `XEOcDkKAkc1R8FET` | n/a | ❌ | HR-policy template from another project, not Mashoora | **Archive** |

**Overall:** about **75%**. The logic in almost every workflow is complete and follows the spec. Most of what's left is wiring: sub-workflow IDs, credentials, webhook paths and the error-workflow setting. There are four real logic bugs (WF-03 embeddings, WF-03 SW-01 inputs, WF-05 prompt, and the WF-02A/02B loop aggregation), plus the missing SW-04L.

---

## 2. Cross-cutting fixes (affect several workflows)

### 2.1 Replace placeholder sub-workflow IDs
Open each **Execute Sub-workflow** node → *Workflow* → switch to **From list** → pick the workflow.

| Workflow | Node | Currently | Set to |
|---|---|---|---|
| WF-02A | `2. Execute Sub-workflow: SW-01 Run Bootstrap` | `REPLACE_WITH_SW01_WORKFLOW_ID` | **SW-01** (`gJx3ZWD5ODAjC69H`) |
| WF-02A | `6. Execute Sub-workflow: SW-02 (summary_map)` | `REPLACE_WITH_SW02_WORKFLOW_ID` | **SW-02 Model Call** (`MpHCX1pI4Kw0cc0f`) |
| WF-02A | `9. Execute Sub-workflow: SW-02 (summary_merge)` | `REPLACE_WITH_SW02_WORKFLOW_ID` | **SW-02 Model Call** |
| WF-02A | `15. Execute Sub-workflow: SW-03 Citations Validator` | `REPLACE_WITH_SW03_WORKFLOW_ID` | **SW-03** (`dehEFTONbI3GGGcW`) |
| WF-02B | `2. …SW-01`, `6. …(timeline_map)`, `9. …(timeline_merge)`, `14. …SW-03` | placeholders | SW-01 / SW-02 / SW-02 / SW-03 |
| WF-04 | `2. …SW-01`, `6. …SW-02 Model Call`, `11. …SW-03` | placeholders | SW-01 / SW-02 / SW-03 |
| WF-00 | `Execute Sub-workflow: SW-04L Embed & Store` | **empty** (SW-04L doesn't exist) | see §3.6 |

> After you pick the workflow from the list, check that the input fields under *Workflow Inputs* still hold the same expressions. When the node reloads the sub-workflow's input schema it can drop fields.

### 2.2 Postgres nodes with no credential selected
Open each node → *Credential to connect with* → **Mashoora Supabase Postgres**.

| Workflow | Nodes |
|---|---|
| SW-03 | `4. Postgres: validate_citations`, `6b. Postgres: Insert citations`, `7b1. Flag case_events`, `7b2. Flag summary_claims`, `7b3. Flag analysis_items`, `7b4. Flag chat_messages` |
| WF-02A | `7. Postgres: set_run_progress`, `10. Postgres: Insert case_summaries`, `13. Postgres: Insert summary_claims`, `16. Postgres: complete_run` |
| WF-02B | `7. Postgres: set_run_progress`, `12. Postgres: Insert case_events`, `15. Postgres: complete_run` |
| WF-04 | `5. Postgres: set_run_progress (25%)`, `9. Postgres: Insert analysis_items`, `12. Postgres: complete_run` |

### 2.3 Webhook paths don't match what the web backend calls
The backend (`Web/backend/src/lib/n8n.ts`) calls `POST {N8N_WEBHOOK_BASE_URL}/wf-02a-summary`, `/wf-02b-timeline` and `/wf-04-analyze`, and WF-06 re-calls the same paths. Right now these three webhooks still have random UUID paths, so every call returns **404**.

| Workflow | Webhook node | Current *Path* | Change *Path* to |
|---|---|---|---|
| WF-02A | `1. Webhook (/wf-02a-summary)` | `f5530d2f-6004-4a93-ae49-3a155fbaa768` | `wf-02a-summary` |
| WF-02B | `1. Webhook (/wf-02b-timeline)` | `7021c8ab-a8c5-4bae-be04-c666b4c6b4f9` | `wf-02b-timeline` |
| WF-04 | `1. Webhook (/wf-04-analyze)` | `29a93dc5-77e4-43c8-bde6-188048d87e2e` | `wf-04-analyze` |

WF-01 (`wf-01-ingest`), WF-03 (`wf-03-retrieve`) and WF-05 (`wf-05-ask`) are already correct.

### 2.4 Webhooks with Header Auth but no credential
In **WF-02B** `1. Webhook` and **WF-04** `1. Webhook`, *Authentication* is "Header Auth" but no credential is selected → choose **Mashoora Webhook Secret**.

### 2.5 WF-06 is never triggered: set it as the Error Workflow
None of the workflows has an *Error workflow* set in their settings, so `WF-06 Error Handling` never runs. Failed runs then stay `running` until WF-07 marks them stale.

For **WF-01, WF-02A, WF-02B, WF-03, WF-04, WF-05**: open the workflow → **⋯ → Settings → Error workflow → `WF-06 Error Handling`** → Save.
(Sub-workflows don't need it: their errors fail the parent, and the parent's error workflow fires with the parent's execution id. That id is the one `start_run` / `start_document` stored.)

### 2.6 n8n Variables used by expressions
WF-01 and WF-06 read `$vars.SUPABASE_URL` and `$vars.N8N_WEBHOOK_BASE_URL`. Create them in **n8n → Overview → Variables**:

| Key | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` (no trailing slash) |
| `N8N_WEBHOOK_BASE_URL` | `https://mashora.app.n8n.cloud/webhook` (no trailing slash) |

> Variables are only available on some n8n Cloud plans. If the Variables tab is locked, replace the `$vars.…` part with the literal URL in these nodes: WF-01 `HTTP Request: Signed URL`, `Execute Sub-workflow: SW-05 OCR Batch` (the `signed_url` input), `HTTP Request: Self-Call /wf-01-ingest`, and WF-06 `HTTP Request: Re-call Origin Webhook`.

### 2.7 Publish / activate
Production webhook URLs only work when the workflow is published. Sub-workflows (SW-01…05) don't need to be active.
- Publish: **WF-01, WF-02A, WF-02B, WF-03, WF-04, WF-05, WF-07** (and WF-00 when you want to use its form).
- **WF-06** is active, but the live version is older than the draft (`sameAsDraft: false`). **Publish it again** so the latest draft goes live.

---

## 3. Per-workflow edits

### 3.1 SW-01 Run Bootstrap (`gJx3ZWD5ODAjC69H`)
1. **`Postgres: start_run`** has *On Error → Continue (using error output)*, but the **error output isn't connected**. If `start_run` throws (run canceled or already running), the parent gets no item and stops silently.
   → Connect the **error output** of `Postgres: start_run` to **`Edit Fields: Return Skipped`**.
2. (Optional) Rename the workflow to `SW-01 Run Bootstrap` so it matches the docs.

### 3.2 SW-02 Model Call (`MpHCX1pI4Kw0cc0f`)
1. **`4. Edit Fields: Normalize Output`**: `tokens_in` / `tokens_out` read `$json.tokenUsage`, which the Basic LLM Chain doesn't output, so `complete_run` always records 0 tokens. Not blocking. If you want real counts, turn on **"Return intermediate steps / token usage"** where it's available, or accept 0 for the MVP.
2. Nothing else. The Switch, the 5 chains, the auto-fix parsers and the schemas match the spec.

### 3.3 SW-03 Citations Validator (`dehEFTONbI3GGGcW`)
1. Credentials on the 6 Postgres nodes (§2.2).
2. **`6b. Postgres: Insert citations`** (Insert, auto-map): after adding the credential, open the node once so it loads the `citations` columns. Then confirm every key in `validRows` (`case_id, owner_id, run_id, event_id, summary_claim_id, analysis_item_id, chat_message_id, kind, document_id, chunk_id, legal_source_id, note_id, quoted_excerpt`) is an existing column.

### 3.4 SW-04 Embed Batch (`G0bZjdWkRmtnCE1y`)
1. **`Edit Fields: Empty Embeddings`** → field `embeddings` has type **String**. Change it to **Array**. As a string it becomes `"[]"` (length 2), and WF-01 `Code: Attach Vectors` then throws "0 chunks but 2 vectors" on any batch with no usable text.
2. **`Edit Fields: Format pgvector Strings`** → field name **`tokens_used `** has a **trailing space**. Rename it to `tokens_used`.
3. **Delete the sticky note "Replace HTTP – Add supabase vectorstore node instead".** This node should **stay an HTTP Request** (see §5). The Supabase Vector Store node cannot write to `document_chunks` / `legal_sources`.
4. (Optional) Add *Settings → Retry on Fail* (3 tries, 2000 ms) on `HTTP Request: OpenAI Embeddings` to handle 429s.

### 3.5 SW-05 OCR Batch (`OwCDnPa6ktTfnzP9`)
1. **Wrong credential:** both `HTTP Request: OCR PDF Page Range` and `HTTP Request: OCR Single Image` use **Mashoora Webhook Secret**. That sends your internal `X-Mashoora-Secret` to Mistral and has no Mistral key, so Mistral answers **401**.
   → Create a **Mashoora OCR Provider** credential (§4.5) and select it in **both** nodes.
2. **Test the last batch:** the PDF node always asks for 10 page indexes. Upload a PDF whose page count is **not** a multiple of 10 (for example 13 pages) and check whether Mistral rejects out-of-range page indexes. If it does, WF-01 needs the real page count first. Mistral's response doesn't include it, so you'd do a first call without `pages`, or store `page_count` from the upload.
3. `Edit Fields: Normalize Pages Contract`: Mistral OCR returns no `confidence` or `handwriting_detected`. In practice `quality` will only ever be `ok` or `unreadable`. That's acceptable for the MVP, but be aware of it.

### 3.6 WF-00 Corpus Ingestion (`BCt31W99SFIqJvdg`)
1. **SW-04L doesn't exist**, so `Execute Sub-workflow: SW-04L Embed & Store` has an empty workflow ID. Replace it **inside the loop** with this chain, keeping the loop wiring (the *loop* output goes in and the last node goes back to `Loop Over Items: Chunks`):
   1. **Aggregate** (*All Item Data* → field `chunks`)
   2. **Execute Sub-workflow → SW-04 Embed Batch**, input `texts` = `{{ $json.chunks.map(c => c.content) }}`
   3. **Code: Attach Vectors (legal)**
      ```js
      const chunks = $('Aggregate').first().json.chunks;
      const emb = $input.first().json.embeddings ?? [];
      if (chunks.length !== emb.length) throw new Error(`${chunks.length} chunks vs ${emb.length} vectors`);
      return [{ json: { rows: chunks.map((c, i) => ({ ...c, embedding: String(emb[i]) })) } }];
      ```
   4. **Postgres (Mashoora Supabase Postgres), Execute Query**
      ```sql
      INSERT INTO public.legal_sources
        (file_id, chunk_key, source_type, title, article_number, ruling_number, heading, content, embedding, source_page)
      SELECT r.file_id, r.chunk_key, r.source_type::public.legal_source_type, r.title, r.article_number,
             r.ruling_number, r.heading, r.content, r.embedding::extensions.vector(1536), r.source_page
        FROM jsonb_to_recordset($1::jsonb) AS r(file_id uuid, chunk_key text, source_type text, title text,
             article_number text, ruling_number text, heading text, content text, embedding text, source_page int)
      ON CONFLICT (file_id, chunk_key) DO UPDATE
        SET content = EXCLUDED.content, embedding = EXCLUDED.embedding,
            heading = EXCLUDED.heading, source_page = EXCLUDED.source_page;
      ```
      Query parameters: `{{ [JSON.stringify($json.rows)] }}`
   (The alternative is to build this as a separate `SW-04L` workflow and select it in the existing node. The result is the same.)
2. **`Extract From File: Read PDF Text`** has *Join Pages = false*. Run it once on a real PDF and confirm it outputs **one item per page**, which `Code: Assemble Pages` assumes. If you get a single item with a `text` array instead, change Assemble Pages to read `$json.text[i]`.
3. Move WF-00 into the Mashoora folder (it's at the root now).
4. If the run fails half-way, `legal_source_files.ingestion_status` stays `processing`. Consider setting this workflow's error workflow, or adding an error branch that sets it to `failed`.
5. Embeddings must be **OpenAI `text-embedding-3-small` / 1536** (through SW-04), the same model WF-03 and WF-05 query with.

### 3.7 WF-01 Document Ingestion (`xUYtZ4f39hCge9UD`)
1. **Delete** the 3 disabled leftover nodes: `Supabase Vector Store` (it targets the `case_documents` table with `match_documents`, both wrong), `Embeddings OpenAI` (no credential) and `Default Data Loader`. Ingestion correctly uses SW-04 + Postgres upsert.
2. Depends on SW-04 fix 3.4-1 and SW-05 fix 3.5-1.
3. `HTTP Request: Signed URL` uses the predefined **Supabase API** credential. The credential must hold the **service_role** key (§4.3), or signing a private-bucket object fails.
4. Set *Error workflow* = WF-06 (§2.5).

### 3.8 WF-02A Summary (`9LypiFPrDNRdozul`) and WF-02B Timeline (`WSt02lnoBsdKLVlK`)
1. Sub-workflow IDs (§2.1), credentials (§2.2), webhook path (§2.3), and for 02B the webhook credential (§2.4).
2. **Loop aggregation bug:** `8. Code: Aggregate Map Outputs & Tokens` uses `$('6. Execute Sub-workflow: SW-02 (…_map)').all()`. Inside a loop, that returns **only the last iteration's** items, so every batch except the last is lost from the summary or timeline.
   Fix:
   - Add an **Edit Fields** node after `7. Postgres: set_run_progress` named `7b. Carry Map Output`. *Mode: JSON* → `{{ $('6. Execute Sub-workflow: SW-02 (summary_map)').item.json }}` (use `timeline_map` in 02B). Connect **`7b` → `5. Loop Over Items`** instead of 7 → 5.
   - Change line 1 of Code 8 to: `const mapRuns = $input.all().map(i => i.json);`
     The loop's *done* output then delivers every batch's result.
3. `4. Code: Group Chunks…` returns no items when the run has no chunks, so the workflow stops and the run stays `running` until the watchdog fails it. Optional: when `chunks.length === 0`, throw `new Error('No processed chunks for this run')` so WF-06 marks it failed right away.
4. `13. Insert summary_claims` / `12. Insert case_events` (auto-map): after adding the credential, open the node so it loads the columns, then check that the keys built in Code 11/10 all exist. `review_flags` is an enum array in 02B, so check the insert accepts `['ambiguous_date']`. If it errors, switch to an *Execute Query* with `jsonb_to_recordset` like WF-01.

### 3.9 WF-03 Legal Retrieval (`ujv2fO7VxbWI3Ihu`)
1. **`Execute Sub-workflow: SW-01 Run Bootstrap`**: only `load_chunks/notes/legal` are filled. **`run_id` and the rest are empty**, so `start_run(NULL)` fails and the workflow does nothing. Set:
   - `run_id` = `{{ $json.body.run_id }}`
   - `execution_id` = `{{ $execution.id }}`
   - `model_id` = `text-embedding-3-small`
   - `prompt_version` = `wf03-v1`
   - `schema_version` = `1.0`
2. **`HTTP Request: Gemini Embed Query` must go.** The corpus is embedded with OpenAI `text-embedding-3-small`, and this node embeds the query with Gemini. The vectors live in different spaces, so similarity scores are meaningless. It also uses the webhook-secret credential (Gemini would reject it). **Replace it with Supabase Vector Store nodes**; see **§5.2** for the exact setup.
3. `Postgres: find_legal_article` only checks law 58/1937 and law 150/1950. That's fine for the MVP; add more laws here as the corpus grows.
4. Set *Error workflow* = WF-06.

### 3.10 WF-04 Analysis (`ilgDosOZJLKCk4xH`)
1. Sub-workflow IDs, credentials, webhook path and webhook credential (§2.1–2.4).
2. Risk: `4. Edit Fields: Build Analysis Context` puts **all** run chunks (SW-01 loads up to 2,000) into one prompt. A large case will exceed gpt-4o's context. For the MVP, cap it, for example `.slice(0, 300)`, or use the summary claims instead of raw chunks.

### 3.11 WF-05 Ask the Case (`iY8rM2Tu6O74T7dg`)
1. **`AI Agent` → *Prompt (User Message)* is corrupted.** It contains a broken, half-duplicated expression (`{{ ($json.notesلة (إن وجدت):\n{{ ($json.legal_sources…`) and template strings without backticks. It will throw an expression error. Replace the whole field with:
   ```
   السؤال: {{ $json.run.params.question }}

   المصادر القانونية المقبولة (إن وجدت):
   {{ ($json.legal_sources || []).map(l => `[LEGAL_SOURCE_ID: ${l.legal_source_id}] ${l.title} ${l.article_number ?? ''}: ${l.content}`).join('\n') || 'لا يوجد' }}

   ملاحظات المحامي المختارة (إن وجدت):
   {{ ($json.notes || []).map(n => `[NOTE_ID: ${n.note_id}] ${n.body}`).join('\n') || 'لا يوجد' }}
   ```
2. `Embeddings OpenAI`: explicitly set **Model = `text-embedding-3-small`** (dimensions 1536 is already set) so it can't drift from the ingestion model.
3. `Postgres Tool: Search Case Chunks`: the run id is put into the SQL with `'{{ … }}'`. It's safer as a parameter: change `'{{ … }}'::uuid` to `$2::uuid` and set *Query Parameters* to `{{ [$fromAI('query', 'Arabic keywords to search in the case files', 'string'), $('Execute sub-workflow: sw-01 Run Bootstrap').first().json.run.id] }}` (then `$1` = query, `$2` = run id).
4. Cosmetic renames: `IF: not_found === fales?` → `IF: answer found?`, `Postgres: complet_run` → `Postgres: complete_run`.
5. Set *Error workflow* = WF-06.

### 3.12 WF-06 Error Handling (`zMGX0C5PJ8unhT6J`)
1. **Publish** the current draft (the live version is older).
2. Make it the *Error workflow* of WF-01…WF-05 (§2.5). Otherwise it never runs.
3. Works only once §2.3 is done (it re-calls `/wf-02a-summary`, etc.).

### 3.13 WF-07 Watchdog (`Jt6Z0uuL1uOFEkUn`)
1. Credentials are set and the SQL matches migration 0002. **Just publish it.**
2. (Optional) Set the Schedule Trigger interval explicitly (for example *Every 5 minutes*). The node currently relies on the default.

### 3.14 The two "WF4a Policy Ingestion" workflows
- `xaTdzhCw9oG6YB4r` (in the Mashoora folder) is an earlier legal-upload attempt and is broken: it inserts into a non-existent `documents` table, expects embeddings in the Vector Store's output (Insert mode doesn't return them), writes `title = null` into `legal_sources.title NOT NULL`, its Embeddings node has no credential, its Data Loader reads metadata keys that don't exist, and the `Ending: Policy Indexed` node references a non-existent node. **WF-00 replaces it → archive it.**
- `XEOcDkKAkc1R8FET` (root) is an HR-policy template (fields like `reviewer_key`) unrelated to Mashoora → **archive it.**

---

## 4. Credentials: what exists, what's missing, how to set them up

| Credential (n8n name) | Type | Exists? | Used by |
|---|---|---|---|
| Mashoora Supabase Postgres | Postgres | ✅ | all Postgres nodes |
| Supabase account | Supabase API | ✅ | WF-01 Signed URL, WF-03/WF-05 Vector Store |
| OpenAI account | OpenAI | ✅ | SW-02, SW-04, WF-05, WF-03 (new) |
| Mashoora Webhook Secret | Header Auth | ✅ | webhook triggers, WF-01 self-call, WF-06 re-call |
| **Mashoora OCR Provider** | Header Auth | ❌ **missing** | SW-05 (both HTTP nodes) |
| Gemini | n/a | **not needed** | once WF-03 switches to OpenAI (§5.2) |

### 4.1 Mashoora Supabase Postgres (verify)
Supabase Dashboard → **Connect** → *Transaction pooler*:
- Host `aws-0-<region>.pooler.supabase.com`, Port `6543`, Database `postgres`, User `postgres.<project-ref>`, Password = your DB password (*Project Settings → Database → Reset password* if you've lost it), **SSL = require**.
- If you see `prepared statement … already exists`, switch to the **Session pooler** (port `5432`).

### 4.2 Mashoora Webhook Secret (verify)
Header Auth → **Name** `X-Mashoora-Secret`, **Value** = exactly the same string as `MASHOORA_WEBHOOK_SECRET` in the backend's Vercel environment.

### 4.3 Supabase account (verify)
Supabase API → **Host** `https://<project-ref>.supabase.co`, **Service Role Secret** = the **service_role** key (*Project Settings → API Keys*), **not** the anon/publishable key. The adapter RPCs `match_*_n8n` are granted to `service_role` only, and the storage bucket is private.

### 4.4 OpenAI account (verify)
OpenAI → API key from platform.openai.com → *API keys*. Make sure the project has billing and access to `gpt-4o`, `gpt-4o-mini` and `text-embedding-3-small`.

### 4.5 Mashoora OCR Provider (create)
1. Get a key at **console.mistral.ai → API Keys → Create new key**.
2. n8n → **Credentials → Add credential → Header Auth**
   - Name: `Authorization`
   - Value: `Bearer <your-mistral-key>`
   - Credential name: `Mashoora OCR Provider`
3. In **SW-05** open `HTTP Request: OCR PDF Page Range` and `HTTP Request: OCR Single Image` → *Credential for Header Auth* → **Mashoora OCR Provider**.

### 4.6 Database prerequisite
The Supabase Vector Store nodes call the migration-0003 functions. In the Supabase SQL editor, confirm they exist:
```sql
select proname from pg_proc where proname in ('match_case_chunks_n8n','match_legal_sources_n8n');
```
If the query returns no rows, run `Docs/DB Scema & migrations/0003_n8n_vector_store_adapters.sql`.

---

## 5. HTTP-Request embedding nodes → Supabase Vector Store

### 5.1 Inventory

| # | Where | Node | Read or write | Replace with Supabase Vector Store? |
|---|---|---|---|---|
| 1 | SW-04 (used by WF-01, and by WF-00 after §3.6) | `HTTP Request: OpenAI Embeddings` | **Write** (ingestion) | **No, keep the HTTP node** (reason below) |
| 2 | WF-03 | `HTTP Request: Gemini Embed Query` (+ `Postgres: match_legal_sources`) | **Read** (search) | **Yes** → §5.2 |
| 3 | WF-05 | already `Supabase Vector Store` (Retrieve as Tool) | Read | ✅ already done |
| 4 | WF-01 | disabled `Supabase Vector Store` + `Embeddings OpenAI` + `Default Data Loader` | Write | **Delete** (§3.7) |
| 5 | WF4a (`xaTdz…`) | `Supabase Vector Store` (insert into `documents`) | Write | **Archive the workflow** (§3.14) |

**Why ingestion stays HTTP (#1):** in *Insert Documents* mode the Supabase Vector Store node writes only `content, metadata, embedding` into the table, with no `ON CONFLICT` upsert. `document_chunks` needs `document_id, case_id, owner_id, page_number, ordinal` (NOT NULL, foreign keys) and an idempotent upsert on `(document_id, page_number, ordinal)`. `legal_sources` needs `file_id, chunk_key, title, …` and has no `metadata` column. So writes must stay **SW-04 (HTTP embeddings) + Postgres upsert**. This is what the integration map (§1) specifies.

### 5.2 WF-03: replace the Gemini HTTP node + `Postgres: match_legal_sources`

**Delete:** `HTTP Request: Gemini Embed Query` and `Postgres: match_legal_sources`.

**Add 3 Supabase Vector Store nodes**, one per bucket, all with the same settings except the name and the filter value:

| Setting | Value |
|---|---|
| Node names | `Vector Store: main`, `Vector Store: not_yet_in_force`, `Vector Store: doctrine` |
| Credential | Supabase account (service_role) |
| Operation Mode | **Get Many** |
| Table Name | `legal_sources` (required by the node; the search actually goes through the query function below) |
| Prompt | `{{ $('Code: Build Query Text').first().json.query_text }}` |
| Limit | `15` |
| Include Metadata | on |
| Options → Query Name | `match_legal_sources_n8n` |
| Options → Metadata Filter | Name `bucket`, Value `main` / `not_yet_in_force` / `doctrine` |
| Settings → Execute Once | **on** |

Add an **Embeddings OpenAI** sub-node to each (OpenAI account, Model **`text-embedding-3-small`**, Dimensions **`1536`**). One Embeddings node can be connected to all three.

**Wiring:**
```
Code: Build Query Text ─┬─► Vector Store: main ──────────────┐
                        ├─► Vector Store: not_yet_in_force ──┼─► Merge (3 inputs, Append) ─► Postgres: search_legal_sources_text ─► Postgres: find_legal_article ─► Code: RRF Merge … ─► (unchanged)
                        └─► Vector Store: doctrine ──────────┘
```
(`search_legal_sources_text` and `find_legal_article` already have *Execute Once* on, so the 45 merged items don't make them run 45 times.)

**Update `Code: RRF Merge Top-10 Per Bucket`.** Replace the lines that build `vec` with the code below. The rest of the code stays as is.
```js
const run = $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run;
const rows = (name) => $(name).all().map(i => i.json).filter(r => r && r.legal_source_id);
const fromVS = (name, bucket) => $(name).all()
  .map(i => ({ legal_source_id: i.json.document?.metadata?.legal_source_id, bucket, score: i.json.score }))
  .filter(r => r.legal_source_id);
const vec = [
  ...fromVS('Vector Store: main', 'main'),
  ...fromVS('Vector Store: not_yet_in_force', 'not_yet_in_force'),
  ...fromVS('Vector Store: doctrine', 'doctrine'),
];
const fts = rows('Postgres: search_legal_sources_text');
const exact = rows('Postgres: find_legal_article');
// … rest of the existing code unchanged (K = 60, buckets, scores, add(), etc.)
```
> Run the node once and look at a Vector Store output item. If the metadata sits somewhere else than `json.document.metadata`, adjust the `fromVS` path to match.

---

## 6. Suggested fix order

1. Run the §4.6 DB check. Create the **Mashoora OCR Provider** credential and verify the other 4 (§4).
2. Create the n8n Variables (§2.6).
3. Fix the sub-workflows: SW-01 (§3.1), SW-03 credentials, SW-04 (§3.4), SW-05 credential (§3.5).
4. WF-01: delete the leftover nodes, publish, then test with a real 13-page PDF upload from the web app.
5. WF-00: replace SW-04L (§3.6), upload law 58/1937 and law 150/1950.
6. WF-02A / 02B / 04: IDs, credentials, paths, loop fix → publish.
7. WF-03: SW-01 inputs + Vector Store swap (§5.2) → publish.
8. WF-05: prompt fix → publish.
9. Set WF-06 as the Error workflow on WF-01…05, republish WF-06, publish WF-07.
10. Archive both WF4a workflows.
11. End-to-end test from the web app: upload → summary → timeline → retrieval → analysis → ask. Also force one failure (for example a bad OpenAI key) to confirm WF-06 marks the run failed and retries.
