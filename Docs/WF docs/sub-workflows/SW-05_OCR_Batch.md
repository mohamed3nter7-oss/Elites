# SW-05: OCR Batch (Provider-Agnostic Wrapper)

- **Exact n8n Workflow Name:** `SW-05 OCR Batch`
- **Called By:** `WF-00 Corpus Ingestion`, `WF-01 Document Ingestion`
- **Credentials Required:** `Mashoora OCR Provider` *(finalize once O6 is locked)*
- **Workflow Settings → Error Workflow:** None (propagates to parent → `WF-06`)

---

## 1. Objective & Contract

Accepts a short-lived signed storage URL + 1-indexed page range (`start_page..end_page`), runs OCR on that batch, and returns a **strict normalized shape**. Because WF-00 and WF-01 depend only on this contract, swapping the OCR provider touches ONLY Node 2 & Node 3 here.

### Input Contract
```json
{
  "signed_url": "https://<ref>.supabase.co/storage/v1/object/sign/...",
  "start_page": 1,
  "end_page": 10,
  "mime_type": "application/pdf | image/jpeg | image/png"
}
```

### Output Contract
```json
{
  "total_pages_in_file": null,
  "pages": [
    {
      "page_number": 1,
      "text": "النص المستخرج من الصفحة...",
      "ocr_confidence": 0.94,
      "quality": "ok | low_confidence | handwritten | unreadable",
      "quality_notes": null
    }
  ]
}
```
*(Allowed `quality` values match PostgreSQL enum `public.page_quality` exactly.)*

---

## 2. Node Flow

```mermaid
flowchart LR
  T["1. Execute Workflow Trigger"] --> SW{"2. IF: Is PDF?"}
  SW -- "True (PDF)" --> H1["3a. HTTP Request: OCR PDF Page Range"]
  SW -- "False (Image)" --> H2["3b. HTTP Request: OCR Single Image"]
  H1 --> N["4. Edit Fields: Normalize Pages Contract"]
  H2 --> N
```

---

## 3. Node-by-Node Configuration

*(Template below is wired for **Mistral OCR** `/v1/ocr`, which accepts `document_url` + 0-indexed `pages`. If O6 selects Azure `prebuilt-read`, replace Nodes 3a/3b with Azure POST + 2-second Wait/Poll loop and keep Node 1 & Node 4 identical.)*

### Node 1: `When Executed by Another Workflow`
- **Fields:** `signed_url` (String), `start_page` (Number), `end_page` (Number), `mime_type` (String).

### Node 2: `IF: Is PDF?` (`IF`)
- **Condition:** `{{ $json.mime_type }}` `String → equals` `application/pdf`

### Node 3a: `HTTP Request: OCR PDF Page Range` (`HTTP Request`)
- **Method:** `POST`
- **URL:** `https://api.mistral.ai/v1/ocr`
- **Authentication:** `Generic Credential Type` → `Header Auth` → `Mashoora OCR Provider`
- **Send Body:** `ON`, **Body Content Type:** `JSON`, **Specify Body:** `Using JSON`
- **JSON:**
  ```json
  {
    "model": "mistral-ocr-latest",
    "document": {
      "type": "document_url",
      "document_url": "{{ $json.signed_url }}"
    },
    "pages": "{{ ($json.start_page - 1) + '-' + ($json.end_page - 1) }}"
  }
  ```
- **Options → Timeout:** `120000` (2 minutes)
- **Settings → Retry On Fail:** `ON`, **Max Tries:** `3`, **Wait Between Tries (ms):** `3000`.

### Node 3b: `HTTP Request: OCR Single Image` (`HTTP Request`)
- Same URL, auth, timeout, and retry settings as 3a.
- **JSON:**
  ```json
  {
    "model": "mistral-ocr-latest",
    "document": {
      "type": "image_url",
      "image_url": "{{ $json.signed_url }}"
    }
  }
  ```

### Node 4: `Edit Fields: Normalize Pages Contract` (`Edit Fields (Set)`)
- **Include Other Input Fields:** `OFF`
- `total_pages_in_file` (Number): `{{ $json.usage_info?.pages_processed ? null : null }}` *(populate if your O6 provider returns total PDF page count; `null` tells WF-01 to stop when `pages.length < batch_size`)*.
- `pages` (Array):
  ```javascript
  {{
    ($json.pages ?? []).map((p, idx) => {
      const text = (p.markdown ?? p.text ?? '').trim();
      const conf = typeof p.confidence === 'number' ? p.confidence : null;
      const isHandwritten = Boolean(p.handwriting_detected);
      let quality = 'ok';
      let quality_notes = null;
      if (text.length < 20) {
        quality = 'unreadable';
        quality_notes = 'Less than 20 characters extracted';
      } else if (isHandwritten) {
        quality = 'handwritten';
        quality_notes = 'Handwriting detected';
      } else if (conf !== null && conf < 0.75) {
        quality = 'low_confidence';
        quality_notes = `OCR confidence ${conf}`;
      }
      return {
        page_number: typeof p.index === 'number' ? p.index + 1 : ($('When Executed by Another Workflow').first().json.start_page + idx),
        text,
        ocr_confidence: conf,
        quality,
        quality_notes
      };
    })
  }}
  ```

---

## 4. Testing
Pass a 5-minute Supabase signed URL of a 3-page Arabic PDF with `start_page = 1`, `end_page = 3`, `mime_type = "application/pdf"`. Confirm `pages` has 3 objects with 1-indexed `page_number` (`1, 2, 3`), clean Arabic `text`, and valid `quality` enum values.
