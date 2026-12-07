# WF-02A: Summary & Facts Extraction

- **Exact n8n Workflow Name:** `WF-02A Summary`
- **Webhook Path:** `POST /wf-02a-summary`
- **Triggered By:** Express (`POST /api/runs` with `task_type = 'summary'`) or `WF-06` retry
- **Calls Sub-Workflows:** `SW-01 Run Bootstrap`, `SW-02 Model Call`, `SW-03 Citations Validator`
- **Credentials Required:** `Mashoora Webhook Secret`, `Mashoora Supabase Postgres`
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`

---

## 1. Objective & Communication Contract

Generates a versioned Arabic case summary (`case_summaries`) and structured claims (`summary_claims` across `overview`, `facts`, `parties`, `charges`, `dates`, `places`, `amounts`) strictly from the run's frozen files using map-reduce, then validates all citations via `SW-03`.

### Inbound Webhook Payload
```json
{ "run_id": "uuid" }
```

---

## 2. Node Flow

```mermaid
flowchart LR
  W["1. Webhook (/wf-02a-summary)"] --> SW1["2. Execute Sub-workflow: SW-01 Bootstrap"]
  SW1 --> I1{"3. IF: started?"}
  I1 -- "False" --> END0["Stop Quietly"]
  I1 -- "True" --> B["4. Code: Group Chunks (~20-Page Batches)"]
  B --> L["5. Loop Over Items (1 batch)"]
  L --> SW2M["6. Execute Sub-workflow: SW-02 (summary_map)"]
  SW2M --> PR["7. Postgres: set_run_progress"]
  PR --> L
  L -- "Done" --> AGG["8. Aggregate: Partial Maps"]
  AGG --> SW2F["9. Execute Sub-workflow: SW-02 (summary_merge)"]
  SW2F --> S1["10. Postgres: Insert case_summaries"]
  S1 --> C1["11. Code: Prepare Claims with UUIDs"]
  C1 --> SO["12. Split Out: claims"]
  SO --> S2["13. Postgres: Insert summary_claims"]
  S2 --> A2["14. Aggregate"]
  A2 --> SW3["15. Execute Sub-workflow: SW-03 Citations"]
  SW3 --> DONE["16. Postgres: complete_run"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `Webhook`
- **Path:** `wf-02a-summary` · **Method:** `POST` · **Auth:** `Header Auth (Mashoora Webhook Secret)` · **Respond:** `Immediately`.

### Node 2: `Execute Sub-workflow: SW-01 Run Bootstrap`
- `run_id`: `{{ $json.body.run_id }}`
- `execution_id`: `{{ $execution.id }}` *(CRITICAL for WF-06!)*
- `model_id`: `gpt-4o-mini`
- `prompt_version`: `wf02a-v1`
- `schema_version`: `1.0`
- `load_chunks`: `true`
- `load_notes`: `false`
- `load_legal`: `false`

### Node 3: `IF: started?`
- Condition: `{{ $json.started }}` `Boolean → is true`. False → leave unconnected (stops quietly).

### Node 4: `Code: Group Chunks into ~20-Page Batches` (`Code` — JS)
```javascript
const chunks = $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.chunks || [];
const batches = [];
let current = [], pageSet = new Set();

for (const c of chunks) {
  const key = `${c.document_id}:${c.page_number}`;
  if (pageSet.size >= 20 && !pageSet.has(key)) {
    batches.push(current);
    current = [];
    pageSet = new Set();
  }
  pageSet.add(key);
  current.push(c);
}
if (current.length) batches.push(current);

return batches.map((b, idx) => ({
  json: {
    batch_index: idx + 1,
    total_batches: batches.length,
    prompt_text: b.map(c =>
      `[DOCUMENT_ID: ${c.document_id} | CHUNK_ID: ${c.chunk_id} | FILE: ${c.file_name} | PAGE: ${c.page_number}]\n${c.content}`
    ).join('\n\n---\n\n')
  }
}));
```

### Node 5–7: `Loop Over Items` (Batch Size `1`) → `SW-02 Model Call` → `Postgres: set_run_progress`
- **SW-02 Inputs:**
  - `schema_name`: `summary_map`
  - `model_id`: `gpt-4o-mini`
  - `temperature`: `0.1`
  - `system_prompt`:
    `أنت مساعد قانوني مصري متخصص في القضايا الجنائية. استخرج الوقائع والأطراف والتهم والتواريخ والأماكن والمبالغ من المقاطع المرفقة فقط باللغة العربية. لكل معلومة، اذكر document_id وchunk_id واقتباسًا حرفيًا (excerpt) من المقطع نفسه لا يقل عن 6 أحرف. لا تخترع أي معلومة أو رقم مادة غير موجود في النص.`
  - `user_prompt`: `{{ $json.prompt_text }}`
- **Postgres: `set_run_progress`:**
  ```sql
  SELECT public.set_run_progress($1::uuid, $2::int);
  ```
  Params: `{{ [$('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run.id, Math.min(75, Math.round(($('Loop Over Items').item.json.batch_index / $('Loop Over Items').item.json.total_batches) * 75))] }}`

### Node 8–9: `Aggregate` → `Execute Sub-workflow: SW-02 (summary_merge)`
- **SW-02 Inputs:**
  - `schema_name`: `summary_merge`
  - `model_id`: `gpt-4o-mini`
  - `system_prompt`:
    `ادمج الاستخراجات الجزئية التالية في ملخص نهائي منظم للقضية الجنائية باللغة العربية بدون تكرار. حافظ على كل document_id وchunk_id والاقتباس الحرفي (excerpt) كما وردت. بالنسبة لقسم parties، يجب أن تكون قيمة data.role واحدة فقط من: accused, victim, witness, arresting_officer, prosecutor, other.`
  - `user_prompt`: `{{ JSON.stringify($json.data.map(d => d.parsed)) }}`

### Node 10: `Postgres: Insert case_summaries`
```sql
INSERT INTO public.case_summaries (case_id, owner_id, run_id, overview)
VALUES ($1::uuid, $2::uuid, $3::uuid, $4)
RETURNING id;
```
Params: `{{ [$('SW-01').first().json.run.case_id, $('SW-01').first().json.run.owner_id, $('SW-01').first().json.run.id, $json.parsed.overview] }}`

### Node 11: `Code: Prepare Claims & Citations Payload` (`Code` — JS)
Generates deterministic UUIDs (`crypto.randomUUID()`) for each claim so `summary_claims` rows and `SW-03` citation items link cleanly:
```javascript
const crypto = require('crypto');
const run = $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run;
const summary_id = $('Postgres: Insert case_summaries').first().json.id;
const parsed = $('Execute Sub-workflow: SW-02 (summary_merge)').first().json.parsed;
const allowedRoles = new Set(['accused','victim','witness','arresting_officer','prosecutor','other']);

const claims = [];
const citationItems = [];
const counters = {};

for (const c of parsed.claims || []) {
  const id = crypto.randomUUID();
  const section = c.section || 'other';
  const ordinal = counters[section] ?? 0;
  counters[section] = ordinal + 1;

  const data = c.data && typeof c.data === 'object' ? { ...c.data } : {};
  if (section === 'parties' && !allowedRoles.has(data.role)) data.role = 'other';

  claims.push({
    id, summary_id, case_id: run.case_id, owner_id: run.owner_id,
    section, ordinal, claim_text: c.claim_text, data
  });
  citationItems.push({ target_id: id, citations: c.citations || [] });
}
return [{ json: { claims, citationItems, parsed } }];
```

### Node 12–14: `Split Out (claims)` → `Postgres: Insert summary_claims` (`Map Automatically`) → `Aggregate`

### Node 15: `Execute Sub-workflow: SW-03 Citations Validator`
- `run_id`: `{{ $('SW-01').first().json.run.id }}`
- `case_id`: `{{ $('SW-01').first().json.run.case_id }}`
- `owner_id`: `{{ $('SW-01').first().json.run.owner_id }}`
- `target_type`: `summary_claim`
- `items`: `{{ $('Code: Prepare Claims & Citations Payload').first().json.citationItems }}`

### Node 16: `Postgres: complete_run`
```sql
SELECT * FROM public.complete_run($1::uuid, $2::jsonb, $3::int, $4::int, NULL);
```
Params: `{{ [run.id, JSON.stringify($('SW-02 (summary_merge)').first().json.parsed), total_tokens_in, total_tokens_out] }}`

---

## 4. Testing
1. **Canary Isolation Test (FR-C5):** Select File A only (not File B with unique canary string). Trigger `/wf-02a-summary`. Confirm `summary_claims` and `citations` contain zero references to File B.
2. Confirm every claim in `summary_claims` has either >= 1 row in `citations` OR `review_flags` containing `no_citation` / `invalid_citation`.
