# WF-01: Document Ingestion (Single Batch Per Execution, OCR All Pages)

- **Exact n8n Workflow Name:** `WF-01 Document Ingestion`
- **Webhook Path:** `POST /wf-01-ingest`
- **Triggered By:** Express (`POST /api/documents`, `POST /api/documents/:id/retry`) and **itself** (self-chaining for Batch 2, Batch 3, ...)
- **Calls Sub-Workflows:** `SW-05 OCR Batch`, `SW-04 Embed Batch`
- **Credentials Required:** `Mashoora Webhook Secret`, `Mashoora Supabase Postgres`, `Mashoora Supabase API`
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`

---

## 1. Objective & Communication Contract

Processes **one 10-page batch per execution** (staying safely inside n8n Cloud time & memory limits, R-02), runs OCR on every page via `SW-05`, splits each page into `<= 800`-token chunks (never crossing a page), embeds via `SW-04`, upserts into `document_pages` and `document_chunks`, and either chains the next batch or calls `finalize_document`.

### Inbound Webhook Payload
```json
{
  "document_id": "uuid",
  "next_page": 1
}
```
*(Express sends `{ "document_id": "<uuid>" }` — `next_page` defaults to `1` on Batch 1, or resumes after `pages_done` on retry.)*

---

## 2. Node Flow

```mermaid
flowchart LR
  W["1. Webhook (/wf-01-ingest)"] --> N1["2. Edit Fields: Parse Input"]
  N1 --> P1["3. Postgres: Load Document"]
  P1 --> I1{"4. IF: pending or failed?"}
  I1 -- "True (Batch 1 / Retry)" --> P2a["5a. Postgres: start_document"]
  I1 -- "False (Chained Batch)" --> P2b["5b. Postgres: touch_document_heartbeat"]
  P2a --> U["6. HTTP Request: Signed URL"]
  P2b --> U
  U --> SW5["7. Execute Sub-workflow: SW-05 OCR Batch"]
  SW5 --> I2{"8. IF: pages.length > 0?"}
  I2 -- "False" --> FIN["14. Postgres: finalize_document"]
  I2 -- "True" --> SO1["9. Split Out: pages"]
  SO1 --> P3["10. Postgres: Upsert document_pages"]
  P3 --> C1["11. Code: Chunk Pages (<=800 tok/page)"]
  C1 --> SW4["12. Execute Sub-workflow: SW-04 Embed Batch"]
  SW4 --> P4["13. Postgres: Upsert document_chunks"]
  P4 --> I3{"14a. IF: More Pages?"}
  I3 -- "True" --> SELF["15. HTTP Request: Self-Call /wf-01-ingest"]
  I3 -- "False" --> FIN
```

---

## 3. Node-by-Node Configuration

### Node 1: `Webhook` (`Webhook`)
- **HTTP Method:** `POST`
- **Path:** `wf-01-ingest`
- **Authentication:** `Header Auth` → `Mashoora Webhook Secret`
- **Respond:** `Immediately` (Response Code `200`, Body `{ "accepted": true }`)

### Node 2: `Edit Fields: Parse Input` (`Edit Fields (Set)`)
- `document_id` (String): `{{ $json.body.document_id }}`
- `batch_size` (Number): `10`
- `requested_next_page` (Number): `{{ Number($json.body.next_page ?? 0) }}`

### Node 3: `Postgres: Load Document` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Query:** `SELECT * FROM public.case_documents WHERE id = $1::uuid AND deleted_at IS NULL;`
- **Query Replacement:** `{{ [$json.document_id] }}`

### Node 4: `IF: pending or failed?` (`IF`)
- **Condition:** `{{ ['pending', 'failed'].includes($json.status) }}` `Boolean → is true`

### Node 5a (True): `Postgres: start_document`
- **Query:** `SELECT * FROM public.start_document($1::uuid, NULL, $2::text);`
- **Query Replacement:** `{{ [$json.id, $execution.id] }}`
- *(Records `$execution.id` so WF-06 can mark this file `failed` if an error occurs.)*

### Node 5b (False — `processing`): `Postgres: touch_document_heartbeat`
- **Query:** `SELECT * FROM public.touch_document_heartbeat($1::uuid, $2::text, NULL);`
- **Query Replacement:** `{{ [$json.id, $execution.id] }}`
- *(Refreshes `heartbeat_at` for WF-07 Watchdog and updates `n8n_execution_id` to this batch's execution ID.)*

### Node 6: `HTTP Request: Signed URL` (`HTTP Request`)
- **Method:** `POST`
- **URL:** `{{ $vars.SUPABASE_URL }}/storage/v1/object/sign/case-documents/{{ $json.storage_path }}`
- **Authentication:** `Predefined Credential Type` → `Supabase API` → `Mashoora Supabase API`
- **Send Body:** `JSON` → `{ "expiresIn": 300 }`

### Node 7: `Execute Sub-workflow: SW-05 OCR Batch`
- **Workflow:** `SW-05 OCR Batch`
- **Inputs:**
  - `signed_url`: `{{ $vars.SUPABASE_URL + '/storage/v1' + $json.signedURL }}`
  - `start_page`: `{{ $('Edit Fields: Parse Input').first().json.requested_next_page > 0 ? $('Edit Fields: Parse Input').first().json.requested_next_page : (($('Postgres: Load Document').first().json.pages_done ?? 0) + 1) }}`
  - `end_page`: `{{ ($('Edit Fields: Parse Input').first().json.requested_next_page > 0 ? $('Edit Fields: Parse Input').first().json.requested_next_page : (($('Postgres: Load Document').first().json.pages_done ?? 0) + 1)) + 9 }}`
  - `mime_type`: `{{ $('Postgres: Load Document').first().json.mime_type }}`

### Node 8: `IF: pages.length > 0?` (`IF`)
- **Condition:** `{{ ($json.pages ?? []).length }}` `Number → is greater than` `0`
- **False → jump straight to Node 14 (`finalize_document`)**.

### Node 9: `Split Out: pages` (`Split Out`)
- **Field To Split Out:** `pages`

### Node 10: `Postgres: Upsert document_pages` (`Postgres`)
- **Query:**
  ```sql
  INSERT INTO public.document_pages
    (document_id, case_id, owner_id, page_number, status, text, extraction_method, ocr_confidence, quality, quality_notes)
  VALUES
    ($1::uuid, $2::uuid, $3::uuid, $4::int, 'ready', $5, 'ocr', $6::numeric, $7::public.page_quality, $8)
  ON CONFLICT (document_id, page_number) DO UPDATE
    SET text = EXCLUDED.text,
        status = 'ready',
        extraction_method = 'ocr',
        ocr_confidence = EXCLUDED.ocr_confidence,
        quality = EXCLUDED.quality,
        quality_notes = EXCLUDED.quality_notes;
  ```
- **Query Replacement:**
  `{{ [$('Postgres: Load Document').first().json.id, $('Postgres: Load Document').first().json.case_id, $('Postgres: Load Document').first().json.owner_id, $json.page_number, $json.text, $json.ocr_confidence, $json.quality, $json.quality_notes] }}`
- *(Statement trigger automatically updates `case_documents.pages_done` and `pages_flagged` → Supabase Realtime updates the UI immediately.)*

### Node 11: `Code: Chunk Pages` (`Code` — JS, Run Once for All Items)
```javascript
const doc = $('Postgres: Load Document').first().json;
const pages = $('Execute Sub-workflow: SW-05 OCR Batch').first().json.pages || [];
const MAX_CHARS = 2800; // ~800 Arabic tokens; never crosses a page boundary
const chunks = [];

for (const p of pages) {
  const paras = (p.text || '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
  let buf = '', ord = 0;
  for (const para of paras) {
    if ((buf + '\n\n' + para).length > MAX_CHARS && buf) {
      chunks.push({ document_id: doc.id, case_id: doc.case_id, owner_id: doc.owner_id, page_number: p.page_number, ordinal: ord++, content: buf, token_count: Math.ceil(buf.length / 3.5) });
      buf = para;
    } else {
      buf = buf ? `${buf}\n\n${para}` : para;
    }
  }
  if (buf) {
    chunks.push({ document_id: doc.id, case_id: doc.case_id, owner_id: doc.owner_id, page_number: p.page_number, ordinal: ord++, content: buf, token_count: Math.ceil(buf.length / 3.5) });
  }
}

return [{ json: { chunks, texts: chunks.map(c => c.content) } }];
```

### Node 12: `Execute Sub-workflow: SW-04 Embed Batch`
- **Workflow:** `SW-04 Embed Batch`
- **Input:** `texts = {{ $json.texts }}`

### Node 13: `Code: Attach Vectors` → `Split Out` → `Postgres: Upsert document_chunks`
- **Code** zips `chunks[i]` with `embeddings[i]`, then **Postgres** executes:
  ```sql
  INSERT INTO public.document_chunks
    (document_id, case_id, owner_id, page_number, ordinal, content, embedding, token_count)
  VALUES
    ($1::uuid, $2::uuid, $3::uuid, $4::int, $5::int, $6, $7::extensions.vector(1536), $8::int)
  ON CONFLICT (document_id, page_number, ordinal) DO UPDATE
    SET content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        token_count = EXCLUDED.token_count;
  ```
- Follow with **Aggregate** to collapse back to 1 item before Node 14a.

### Node 14a: `IF: More Pages?` (`IF`)
- **Condition:**
  `{{ $('Postgres: Load Document').first().json.mime_type === 'application/pdf' && ($('Execute Sub-workflow: SW-05 OCR Batch').first().json.pages ?? []).length === 10 }}`
  `Boolean → is true`

### Node 15 (True): `HTTP Request: Self-Call /wf-01-ingest`
- **Method:** `POST`
- **URL:** `{{ $vars.N8N_WEBHOOK_BASE_URL }}/wf-01-ingest`
- **Authentication:** `Generic Credential Type` → `Header Auth` → `Mashoora Webhook Secret`
- **JSON Body:**
  ```json
  {
    "document_id": "{{ $('Postgres: Load Document').first().json.id }}",
    "next_page": {{ Math.max(...$('Execute Sub-workflow: SW-05 OCR Batch').first().json.pages.map(p => p.page_number)) + 1 }}
  }
  ```

### Node 14 (False): `Postgres: finalize_document`
- **Query:**
  ```sql
  UPDATE public.case_documents
     SET page_count = coalesce(page_count, pages_done)
   WHERE id = $1::uuid;
  SELECT public.finalize_document($1::uuid) AS final_status;
  ```
- **Query Replacement:** `{{ [$('Postgres: Load Document').first().json.id] }}`

---

## 4. Testing
1. Upload a 25-page PDF via Express. Confirm 3 separate WF-01 executions run sequentially (pages 1–10, 11–20, 21–25), Realtime updates `pages_done`, and final status is `ready` or `needs_review`.
2. Call `POST /api/documents/:id/retry` after forcing a failure on Batch 2. Confirm pages 1–10 are not duplicated and total `document_chunks` count is unchanged.
