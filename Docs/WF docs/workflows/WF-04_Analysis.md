# WF-04: On-Demand Criminal Defense Analysis

- **Exact n8n Workflow Name:** `WF-04 Analysis`
- **Webhook Path:** `POST /wf-04-analyze`
- **Triggered By:** Express (`POST /api/runs` with `task_type = 'analysis'`) or `WF-06` retry
- **Calls Sub-Workflows:** `SW-01 Run Bootstrap`, `SW-02 Model Call`, `SW-03 Citations Validator`
- **Credentials Required:** `Mashoora Webhook Secret`, `Mashoora Supabase Postgres`
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`

---

## 1. Objective & Communication Contract

Produces the 7 structured criminal-defense analysis sections (`facts_summary`, `parties`, `charges`, `contradictions`, `defense_points`, `missing_evidence`, `follow_up_questions`) grounded strictly in the run's frozen files, lawyer-accepted legal sources, and ticked notes. Labels every point `explicit` or `inference` and validates all citations (`document`, `legal_source`, `note`) via `SW-03`.

### Inbound Webhook Payload
```json
{ "run_id": "uuid" }
```

---

## 2. Node Flow

```mermaid
flowchart LR
  W["1. Webhook (/wf-04-analyze)"] --> SW1["2. Execute Sub-workflow: SW-01 Bootstrap"]
  SW1 --> I1{"3. IF: started?"}
  I1 -- "True" --> CTX["4. Edit Fields: Build Analysis Context"]
  CTX --> PR["5. Postgres: set_run_progress (25%)"]
  PR --> SW2["6. Execute Sub-workflow: SW-02 (analysis)"]
  SW2 --> C1["7. Code: Assign UUIDs & Normalize Sections"]
  C1 --> SO["8. Split Out: rows"]
  SO --> INS["9. Postgres: Insert analysis_items"]
  INS --> AGG["10. Aggregate"]
  AGG --> SW3["11. Execute Sub-workflow: SW-03 Citations"]
  SW3 --> DONE["12. Postgres: complete_run"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `Webhook`
- **Path:** `wf-04-analyze` · **Method:** `POST` · **Auth:** `Header Auth (Mashoora Webhook Secret)` · **Respond:** `Immediately`.

### Node 2: `Execute Sub-workflow: SW-01 Run Bootstrap`
- `run_id`: `{{ $json.body.run_id }}`
- `execution_id`: `{{ $execution.id }}`
- `model_id`: `gpt-4o` *(strongest affordable model for legal reasoning)*
- `prompt_version`: `wf04-v1`
- `schema_version`: `1.0`
- `load_chunks`: `true`
- `load_notes`: `true`
- `load_legal`: `true`

### Node 3: `IF: started?`
- Condition: `{{ $json.started }}` `Boolean → is true`.

### Node 4: `Edit Fields: Build Analysis Context` (`Edit Fields (Set)`)
- `user_prompt` (String):
  ```javascript
  {{
    "=== CASE CHUNKS ===\n" +
    ($json.chunks || []).map(c =>
      `[DOCUMENT_ID: ${c.document_id} | CHUNK_ID: ${c.chunk_id} | FILE: ${c.file_name} | PAGE: ${c.page_number}]\n${c.content}`
    ).join("\n\n") +
    "\n\n=== ACCEPTED LEGAL SOURCES ===\n" +
    (($json.legal_sources || []).length
      ? $json.legal_sources.map(l =>
          `[LEGAL_SOURCE_ID: ${l.legal_source_id} | TITLE: ${l.title} | ARTICLE: ${l.article_number ?? ''} | STATUS: ${l.status}]\n${l.content}`
        ).join("\n\n")
      : "لا توجد نصوص قانونية مختارة.") +
    "\n\n=== LAWYER NOTES ===\n" +
    (($json.notes || []).length
      ? $json.notes.map(n => `[NOTE_ID: ${n.note_id}]\n${n.body}`).join("\n\n")
      : "لا توجد ملاحظات مختارة.")
  }}
  ```

### Node 5: `Postgres: set_run_progress`
- Query: `SELECT public.set_run_progress($1::uuid, 25);`

### Node 6: `Execute Sub-workflow: SW-02 Model Call`
- `schema_name`: `analysis`
- `model_id`: `gpt-4o`
- `temperature`: `0.1`
- `system_prompt`:
  `أنت مساعد تحليل قانوني لمحامي دفاع جنائي مصري. قدّم تحليلاً منظماً باللغة العربية يغطي الأقسام السبعة: facts_summary, parties, charges, contradictions, defense_points, missing_evidence, follow_up_questions. لكل نقطة حدد basis كـ explicit (صريح في النص) أو inference (استنتاج قانوني). استشهد فقط بالمعرفات المرفقة (document_id+chunk_id للمستندات، legal_source_id للنصوص القانونية المقبولة، note_id لملاحظات المحامي) مع اقتباس حرفي لا يقل عن 6 أحرف. لا تخترع أي نص قانوني أو رقم مادة غير موجود في قسم ACCEPTED LEGAL SOURCES.`
- `user_prompt`: `{{ $('Edit Fields: Build Analysis Context').first().json.user_prompt }}`

### Node 7: `Code: Assign UUIDs & Normalize Sections` (`Code` — JS)
```javascript
const crypto = require('crypto');
const run = $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run;
const parsed = $('Execute Sub-workflow: SW-02 Model Call').first().json.parsed;
const allowedSections = new Set(['facts_summary','parties','charges','contradictions','defense_points','missing_evidence','follow_up_questions']);

const rows = [];
const citationItems = [];
const counters = {};

for (const item of parsed.items || []) {
  const id = crypto.randomUUID();
  const section = allowedSections.has(item.section) ? item.section : 'facts_summary';
  const ordinal = counters[section] ?? 0;
  counters[section] = ordinal + 1;
  const basis = item.basis === 'explicit' ? 'explicit' : 'inference';

  rows.push({
    id, run_id: run.id, case_id: run.case_id, owner_id: run.owner_id,
    section, ordinal, text: item.text, basis
  });
  citationItems.push({ target_id: id, citations: item.citations || [] });
}
return [{ json: { rows, citationItems, parsed } }];
```

### Node 8–10: `Split Out (rows)` → `Postgres: Insert analysis_items` (`Map Automatically`) → `Aggregate`

### Node 11: `Execute Sub-workflow: SW-03 Citations Validator`
- `target_type`: `analysis_item`
- `items`: `{{ $('Code: Assign UUIDs & Normalize Sections').first().json.citationItems }}`

### Node 12: `Postgres: complete_run`
- Calls `complete_run` with `parsed`, `tokens_in`, and `tokens_out`.

---

## 4. Testing
1. Verify `create_run` rejects an `analysis` run with 0 accepted legal sources unless `params.skip_legal = true`.
2. Run `/wf-04-analyze` with 2 files + 2 accepted legal sources + 1 ticked note. Confirm `citations` contains rows of `kind = 'document'`, `'legal_source'`, and `'note'` and zero unticked notes appear.
