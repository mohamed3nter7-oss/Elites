# SW-03: Citations Validator & Saver

- **Exact n8n Workflow Name:** `SW-03 Citations Validator`
- **Called By:** `WF-02A Summary`, `WF-02B Timeline`, `WF-04 Analysis`, `WF-05 Ask The Case`
- **Credentials Required:** `Mashoora Supabase Postgres`
- **Workflow Settings → Error Workflow:** None (propagates to parent → `WF-06`)

---

## 1. Objective & Contract

Deterministically validates every citation via `public.validate_citations(p_run_id, p_citations)` (FR-F2), inserts ONLY valid citations into `public.citations`, and marks any target row that had a rejected citation with `invalid_citation` + `needs_review`. *(Uncited rows are automatically flagged `no_citation` when `complete_run` runs `finalize_run_outputs`.)*

### Input Contract
```json
{
  "run_id": "uuid",
  "case_id": "uuid",
  "owner_id": "uuid",
  "target_type": "event | summary_claim | analysis_item | chat_message",
  "items": [
    {
      "target_id": "uuid",
      "citations": [
        {
          "kind": "document | legal_source | note",
          "document_id": "uuid or null",
          "chunk_id": "uuid or null",
          "legal_source_id": "uuid or null",
          "note_id": "uuid or null",
          "excerpt": "النص المقتبس حرفياً"
        }
      ]
    }
  ]
}
```

### Output Contract
```json
{
  "inserted_count": 12,
  "flagged_target_ids": ["uuid"]
}
```

---

## 2. Node Flow

```mermaid
flowchart LR
  T["1. Execute Workflow Trigger"] --> C1["2. Code: Flatten Citations"]
  C1 --> I1{"3. IF: flat.length > 0?"}
  I1 -- "False" --> E0["3b. Edit Fields: 0 inserted"]
  I1 -- "True" --> V["4. Postgres: validate_citations"]
  V --> C2["5. Code: Split Valid & Invalid"]
  C2 --> I2{"6. IF: Valid > 0?"}
  I2 -- "True" --> SO["6a. Split Out: validRows"] --> INS["6b. Postgres: Insert citations"]
  INS --> AGG["6c. Aggregate"] --> I3{"7. IF: Flagged > 0?"}
  I2 -- "False" --> I3
  I3 -- "True" --> SW["7a. Switch: target_type"] --> FL["7b. Postgres: Flag Invalid Targets"] --> OUT["8. Edit Fields: Summary"]
  I3 -- "False" --> OUT
```

---

## 3. Node-by-Node Configuration

### Node 1: `When Executed by Another Workflow`
- **Fields:** `run_id` (String), `case_id` (String), `owner_id` (String), `target_type` (String), `items` (Array).

### Node 2: `Code: Flatten Citations` (`Code` — JavaScript, Run Once for All Items)
```javascript
const input = $input.first().json;
const flat = [];
const meta = [];

for (const item of input.items || []) {
  for (const c of item.citations || []) {
    const kind = c.kind || 'document';
    const excerpt = c.excerpt ?? c.quoted_excerpt ?? '';
    flat.push({
      kind,
      document_id: kind === 'document' ? (c.document_id ?? null) : null,
      chunk_id: kind === 'document' ? (c.chunk_id ?? null) : null,
      legal_source_id: kind === 'legal_source' ? (c.legal_source_id ?? null) : null,
      note_id: kind === 'note' ? (c.note_id ?? null) : null,
      excerpt
    });
    meta.push({
      target_id: item.target_id,
      kind,
      document_id: kind === 'document' ? (c.document_id ?? null) : null,
      chunk_id: kind === 'document' ? (c.chunk_id ?? null) : null,
      legal_source_id: kind === 'legal_source' ? (c.legal_source_id ?? null) : null,
      note_id: kind === 'note' ? (c.note_id ?? null) : null,
      excerpt
    });
  }
}

return [{ json: { ...input, flat, meta } }];
```

### Node 3: `IF: flat.length > 0?` (`IF`)
- **Condition:** `{{ $json.flat.length }}` `Number → is greater than` `0`
- **False → Node 3b (`Edit Fields`):** `inserted_count = 0`, `flagged_target_ids = {{ [] }}`.

### Node 4: `Postgres: validate_citations` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:** `SELECT * FROM public.validate_citations($1::uuid, $2::jsonb);`
- **Query Replacement:** `{{ [$json.run_id, JSON.stringify($json.flat)] }}`

### Node 5: `Code: Split Valid & Invalid` (`Code` — JavaScript, Run Once for All Items)
```javascript
const ctx = $('Code: Flatten Citations').first().json;
const results = $input.all().map(i => i.json);
const fkMap = {
  event: 'event_id',
  summary_claim: 'summary_claim_id',
  analysis_item: 'analysis_item_id',
  chat_message: 'chat_message_id'
};
const fkCol = fkMap[ctx.target_type];
if (!fkCol) throw new Error(`Invalid target_type: ${ctx.target_type}`);

const validRows = [];
const invalidTargets = new Set();

for (const r of results) {
  const src = ctx.meta[r.idx];
  if (!src) continue;
  if (r.ok) {
    validRows.push({
      case_id: ctx.case_id,
      owner_id: ctx.owner_id,
      run_id: ctx.run_id,
      event_id: fkCol === 'event_id' ? src.target_id : null,
      summary_claim_id: fkCol === 'summary_claim_id' ? src.target_id : null,
      analysis_item_id: fkCol === 'analysis_item_id' ? src.target_id : null,
      chat_message_id: fkCol === 'chat_message_id' ? src.target_id : null,
      kind: src.kind,
      document_id: src.document_id,
      chunk_id: src.chunk_id,
      legal_source_id: src.legal_source_id,
      note_id: src.note_id,
      quoted_excerpt: src.excerpt
    });
  } else {
    invalidTargets.add(src.target_id);
  }
}

return [{
  json: {
    target_type: ctx.target_type,
    validRows,
    flagged_target_ids: [...invalidTargets]
  }
}];
```

### Node 6: `IF: Valid > 0?` → `Split Out` → `Postgres: Insert citations`
- **IF Condition:** `{{ $json.validRows.length }}` `is greater than` `0`
- **Split Out:** Field To Split Out: `validRows`
- **Postgres: Insert citations:**
  - Operation: `Insert` (Table: `public.citations`, Mapping Mode: `Map Automatically`).
  - *(DB trigger `citations_enforce_scope` automatically populates `page_number` and `file_name` and double-checks scope.)*
- **Aggregate:** `All Item Data (Into a Single List)` (collapses back to 1 item before Node 7).

### Node 7: `IF: Flagged > 0?` → `Switch: target_type` → `Postgres: Flag Invalid Targets`
- **IF Condition:** `{{ $('Code: Split Valid & Invalid').first().json.flagged_target_ids.length }}` `is greater than` `0`
- **Switch:** `{{ $('Code: Split Valid & Invalid').first().json.target_type }}` with 4 rules (`event`, `summary_claim`, `analysis_item`, `chat_message`).
- **Postgres Query (for `event` — swap table name for `summary_claims` / `analysis_items`):**
  ```sql
  UPDATE public.case_events
     SET review_flags = public.merge_flags(review_flags, ARRAY['invalid_citation']::public.review_flag[]),
         review_status = CASE WHEN review_status = 'ai_extracted' THEN 'needs_review' ELSE review_status END
   WHERE id = ANY($1::uuid[]);
  ```
- **Postgres Query (for `chat_message` — no `review_status` column):**
  ```sql
  UPDATE public.chat_messages
     SET review_flags = public.merge_flags(review_flags, ARRAY['invalid_citation']::public.review_flag[])
   WHERE id = ANY($1::uuid[]);
  ```
- **Query Replacement (all 4):** `{{ [$('Code: Split Valid & Invalid').first().json.flagged_target_ids] }}`

### Node 8: `Edit Fields: Summary` (`Edit Fields (Set)`)
- `inserted_count` (Number): `{{ $('Code: Split Valid & Invalid').first().json.validRows.length }}`
- `flagged_target_ids` (Array): `{{ $('Code: Split Valid & Invalid').first().json.flagged_target_ids }}`

---

## 4. Testing
Pass 1 valid citation + 1 fabricated `chunk_id` on an active `running` test run. Confirm ONLY the valid row is inserted into `public.citations` (with `page_number` and `file_name` filled by DB) and the second target gets `review_flags = {invalid_citation}` and `review_status = 'needs_review'`.
