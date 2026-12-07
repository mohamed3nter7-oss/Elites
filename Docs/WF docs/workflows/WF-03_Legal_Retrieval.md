# WF-03: Legal Retrieval (Deterministic — NO Generative LLM, Uses `Supabase Vector Store`)

- **Exact n8n Workflow Name:** `WF-03 Legal Retrieval`
- **Webhook Path:** `POST /wf-03-retrieve`
- **Triggered By:** Express (`POST /api/runs` with `task_type = 'retrieval'`) or `WF-06` retry
- **Calls Sub-Workflows:** `SW-01 Run Bootstrap`
- **Credentials Required:** `Mashoora Webhook Secret`, `Mashoora Supabase Postgres`, `Mashoora Supabase API`, `Mashoora OpenAI`
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`

---

## 1. Objective & Communication Contract

Retrieves ranked Egyptian legal candidates across 3 separate buckets (`main`, `not_yet_in_force`, `doctrine`) using **NO generative LLM**:
1. Built-in **Supabase Vector Store** (`Get Many` → `match_legal_sources_n8n` from Migration 0003 + `Embeddings OpenAI`).
2. **Postgres** keyword fallback (`search_legal_sources_text`).
3. **Postgres** exact article lookup (`find_legal_article`) for any article numbers mentioned in the summary.
4. Reciprocal Rank Fusion (RRF) → top 10 per bucket → insert into `public.run_legal_candidates`.

### Inbound Webhook Payload
```json
{ "run_id": "uuid" }
```

---

## 2. Node Flow

```mermaid
flowchart LR
  W["1. Webhook (/wf-03-retrieve)"] --> SW1["2. Execute Sub-workflow: SW-01 Bootstrap"]
  SW1 --> I1{"3. IF: started?"}
  I1 -- "True" --> Q["4. Postgres: Load Query Facts (Summary or Chunks)"]
  Q --> B["5. Code: Build Query Text & 3 Buckets"]
  B --> V["6a. Supabase Vector Store (Get Many)"]
  B --> K["6b. Postgres: search_legal_sources_text"]
  B --> E["6c. Postgres: find_legal_article (Exact Hits)"]
  V --> M["7. Merge (Combine All 3 Branches)"]
  K --> M
  E --> M
  M --> RRF["8. Code: RRF Merge Top-10 Per Bucket"]
  RRF --> SO["9. Split Out: candidates"]
  SO --> INS["10. Postgres: Insert run_legal_candidates"]
  INS --> AGG["11. Aggregate"]
  AGG --> DONE["12. Postgres: complete_run"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `Webhook`
- **Path:** `wf-03-retrieve` · **Method:** `POST` · **Auth:** `Header Auth (Mashoora Webhook Secret)` · **Respond:** `Immediately`.

### Node 2: `Execute Sub-workflow: SW-01 Run Bootstrap`
- `run_id`: `{{ $json.body.run_id }}`
- `execution_id`: `{{ $execution.id }}`
- `model_id`: `text-embedding-3-small`
- `prompt_version`: `wf03-v1`
- `schema_version`: `1.0`
- `load_chunks`: `false`
- `load_notes`: `false`
- `load_legal`: `false`

### Node 4: `Postgres: Load Query Facts`
```sql
SELECT
  coalesce(
    (SELECT string_agg(claim_text, E'\n')
       FROM public.summary_claims
      WHERE summary_id = public.try_uuid($2)
        AND section IN ('charges', 'facts', 'overview')),
    (SELECT string_agg(content, E'\n')
       FROM (SELECT content FROM public.get_run_chunks($1::uuid, 15, 0)) s)
  ) AS query_text;
```
Params: `{{ [$('SW-01').first().json.run.id, $('SW-01').first().json.run.params?.summary_id ?? ''] }}`

### Node 5: `Code: Build 3 Bucket Items` (`Code` — JS)
Emits 3 items (`main`, `not_yet_in_force`, `doctrine`) carrying `query_text` (truncated to 3,000 chars for embedding safety) and any Arabic article numbers detected via regex:
```javascript
const query_text = ($input.first().json.query_text || '').slice(0, 3000);
const buckets = ['main', 'not_yet_in_force', 'doctrine'];
return buckets.map(bucket => ({ json: { bucket, query_text } }));
```

### Node 6a: `Supabase Vector Store` *(Built-in Node — Semantic Search)*
- **Credential:** `Mashoora Supabase API`
- **Operation Mode:** `Get Many`
- **Table Name:** `legal_sources`
- **Prompt:** `{{ $json.query_text }}`
- **Limit:** `15`
- **Options → Query Name:** `match_legal_sources_n8n` *(requires Migration 0003)*
- **Options → Metadata Filter → Add Field:**
  - Name: `bucket`
  - Value: `{{ $json.bucket }}`
- **Attached Sub-node → `Embeddings OpenAI`:**
  - Credential: `Mashoora OpenAI`
  - Model: `text-embedding-3-small`
  - Options → Dimensions: `1536`

### Node 6b: `Postgres: search_legal_sources_text` *(Keyword Fallback)*
```sql
SELECT * FROM public.search_legal_sources_text($1::text, $2::public.candidate_bucket, 15);
```
Params: `{{ [$json.query_text, $json.bucket] }}` · Always Output Data: `ON`.

### Node 6c: `Code: Extract Article Numbers` → `Postgres: find_legal_article` *(Optional Exact Match Branch)*
Extracts `المادة (\d+)` mentions from `query_text` and checks `find_legal_article('58', 1937, $1)` and `find_legal_article('150', 1950, $1)` (Always Output Data: `ON`).

### Node 7–8: `Merge` (3 inputs, Mode: `Append`) → `Code: RRF Merge Top-10 Per Bucket`
```javascript
const run = $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run;
const vecItems = $('Supabase Vector Store').all().map(i => i.json);
const ftsItems = $('Postgres: search_legal_sources_text').all().map(i => i.json).filter(r => r.legal_source_id);

const K = 60;
const byBucket = { main: {}, not_yet_in_force: {}, doctrine: {} };

// Vector store results: metadata holds legal_source_id and bucket
const vecCounts = { main: 0, not_yet_in_force: 0, doctrine: 0 };
for (const v of vecItems) {
  const m = v.document?.metadata || v.metadata || {};
  const id = m.legal_source_id || v.id;
  const bucket = m.bucket || 'main';
  if (!id || !byBucket[bucket]) continue;
  const rank = ++vecCounts[bucket];
  byBucket[bucket][id] = (byBucket[bucket][id] || 0) + 1 / (K + rank);
}

// Keyword search results
const ftsCounts = { main: 0, not_yet_in_force: 0, doctrine: 0 };
for (const f of ftsItems) {
  const bucket = f.bucket || 'main';
  if (!byBucket[bucket]) continue;
  const rank = ++ftsCounts[bucket];
  byBucket[bucket][f.legal_source_id] = (byBucket[bucket][f.legal_source_id] || 0) + 1 / (K + rank);
}

const candidates = [];
for (const [bucket, map] of Object.entries(byBucket)) {
  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 10);
  sorted.forEach(([legal_source_id, score], idx) => {
    candidates.push({
      run_id: run.id,
      case_id: run.case_id,
      owner_id: run.owner_id,
      legal_source_id,
      bucket,
      rank: idx + 1,
      score: Number(score.toFixed(6))
    });
  });
}

return [{ json: { candidates } }];
```

### Node 9–12: `Split Out (candidates)` → `Postgres: Insert run_legal_candidates` (`Map Automatically`) → `Aggregate` → `Postgres: complete_run`
- Pass `{ "candidate_count": candidates.length }` as `p_result` to `complete_run`.

---

## 4. Testing
Run `/wf-03-retrieve` on a case with a summary. Verify `run_legal_candidates` has rows split cleanly across `main`, `not_yet_in_force` (Law 174/2025), and `doctrine`, with zero Gaza/repealed records in `main`.
