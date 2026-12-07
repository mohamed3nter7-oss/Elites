# SW-04: Embed Batch (OpenAI `text-embedding-3-small`)

- **Exact n8n Workflow Name:** `SW-04 Embed Batch`
- **Called By:** `WF-00 Corpus Ingestion`, `WF-01 Document Ingestion`
- **Credentials Required:** `Mashoora OpenAI`
- **Workflow Settings → Error Workflow:** None (propagates to parent → `WF-06`)

---

## 1. Objective & Contract

Generates `vector(1536)` embeddings in a single OpenAI batch call and formats them as pgvector literals (`"[0.012,-0.045,...]"`) ready for `Postgres` upserts into `document_chunks` and `legal_sources`.

*(Why HTTP Request here? OpenAI's `/v1/embeddings` accepts an array of up to 100 strings in 1 HTTP call, keeping latency and n8n execution overhead tiny during ingestion.)*

### Input Contract
```json
{
  "texts": ["نص الفقرة الأولى", "نص الفقرة الثانية"]
}
```

### Output Contract
```json
{
  "embeddings": ["[0.0123,-0.0456,...]", "[0.0789,-0.0112,...]"],
  "tokens_used": 340
}
```

---

## 2. Node Flow

```mermaid
flowchart LR
  T["1. Execute Workflow Trigger"] --> I{"2. IF: texts.length > 0?"}
  I -- "False" --> E["2b. Edit Fields: Empty Output"]
  I -- "True" --> H["3. HTTP Request: OpenAI Embeddings"]
  H --> OUT["4. Edit Fields: Format pgvector Strings"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `When Executed by Another Workflow`
- **Field:** `texts` (Array)

### Node 2: `IF: texts.length > 0?` (`IF`)
- **Condition:** `{{ ($json.texts ?? []).length }}` `Number → is greater than` `0`
- **False → Node 2b (`Edit Fields`):** `embeddings = {{ [] }}`, `tokens_used = 0`.

### Node 3: `HTTP Request: OpenAI Embeddings` (`HTTP Request`)
- **Method:** `POST`
- **URL:** `https://api.openai.com/v1/embeddings`
- **Authentication:** `Predefined Credential Type` → `OpenAI` → `Mashoora OpenAI`
- **Send Body:** `ON`, **Body Content Type:** `JSON`, **Specify Body:** `Using JSON`
- **JSON:**
  ```json
  {
    "model": "text-embedding-3-small",
    "dimensions": 1536,
    "input": {{ JSON.stringify($json.texts) }}
  }
  ```
- **Settings → Retry On Fail:** `ON`, **Max Tries:** `3`, **Wait Between Tries (ms):** `2000` *(Tier-1 retry for 429/5xx)*.

### Node 4: `Edit Fields: Format pgvector Strings` (`Edit Fields (Set)`)
- **Include Other Input Fields:** `OFF`
- `embeddings` (Array):
  `{{ $json.data.slice().sort((a, b) => a.index - b.index).map(d => '[' + d.embedding.join(',') + ']') }}`
- `tokens_used` (Number): `{{ $json.usage?.total_tokens ?? 0 }}`

---

## 4. Testing
Run manually with `texts = ["المادة 230 من قانون العقوبات", "أمر حبس احتياطي"]`. Confirm `embeddings.length === 2`, each element starts with `[` and has 1536 comma-separated floats.
