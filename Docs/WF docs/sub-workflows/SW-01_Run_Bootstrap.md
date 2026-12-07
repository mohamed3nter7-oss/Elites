# SW-01: Run Bootstrap

- **Exact n8n Workflow Name:** `SW-01 Run Bootstrap`
- **Called By:** `WF-02A Summary`, `WF-02B Timeline`, `WF-03 Legal Retrieval`, `WF-04 Analysis`, `WF-05 Ask The Case`
- **Credentials Required:** `Mashoora Supabase Postgres`
- **Workflow Settings → Error Workflow:** None (errors propagate to parent workflow → `WF-06 Error Handling`)

---

## 1. Objective & Contract

Atomically transitions a run from `queued` (or `failed` on retry) to `running`, records the **parent workflow's** `n8n_execution_id` (so WF-06 can locate it on error), and loads only the frozen inputs requested by the caller.

### Input Contract (passed by parent `Execute Sub-workflow`)
```json
{
  "run_id": "uuid",
  "execution_id": "{{ $execution.id }}",
  "model_id": "gpt-4o-mini",
  "prompt_version": "wf02a-v1",
  "schema_version": "1.0",
  "load_chunks": true,
  "load_notes": false,
  "load_legal": false
}
```

### Output Contract (returned to parent)
```json
{
  "started": true,
  "run": { "id": "...", "case_id": "...", "owner_id": "...", "task_type": "...", "params": {} },
  "documents": [ { "document_id": "...", "file_name": "...", "page_count": 10, "status": "ready", "pages_flagged": 0 } ],
  "chunks": [ { "chunk_id": "...", "document_id": "...", "file_name": "...", "page_number": 1, "ordinal": 0, "content": "...", "quality": "ok" } ],
  "notes": [ { "note_id": "...", "body": "..." } ],
  "legal_sources": [ { "legal_source_id": "...", "title": "...", "article_number": "...", "content": "...", "status": "in_force" } ]
}
```
*(If the run is already `running`, `succeeded`, or `canceled`, returns `{ "started": false }` cleanly without throwing.)*

---

## 2. Node Flow

```mermaid
flowchart LR
  T["1. Execute Workflow Trigger"] --> S["2. Postgres: start_run"]
  S --> I1{"3. IF: Started OK?"}
  I1 -- "False" --> SK["3b. Edit Fields: Return Skipped"]
  I1 -- "True" --> D["4. Postgres: get_run_documents"]
  D --> AD["5. Aggregate: documents"]
  AD --> IC{"6. IF: load_chunks?"}
  IC -- "True" --> GC["6a. Postgres: get_run_chunks"] --> AC["6b. Aggregate: chunks"]
  IC -- "False" --> EC["6c. Edit Fields: chunks = []"]
  AC --> IN{"7. IF: load_notes?"}
  EC --> IN
  IN -- "True" --> GN["7a. Postgres: get_run_notes"] --> AN["7b. Aggregate: notes"]
  IN -- "False" --> EN["7c. Edit Fields: notes = []"]
  AN --> IL{"8. IF: load_legal?"}
  EN --> IL
  IL -- "True" --> GL["8a. Postgres: get_run_legal_sources"] --> AL["8b. Aggregate: legal_sources"]
  IL -- "False" --> EL["8c. Edit Fields: legal_sources = []"]
  AL --> OUT["9. Edit Fields: Assemble Output"]
  EL --> OUT
```

---

## 3. Node-by-Node Configuration

### Node 1: `When Executed by Another Workflow` (`Execute Workflow Trigger`)
- **Input data mode:** `Define using fields below`
- **Fields:**
  - `run_id` (String)
  - `execution_id` (String)
  - `model_id` (String)
  - `prompt_version` (String)
  - `schema_version` (String)
  - `load_chunks` (Boolean)
  - `load_notes` (Boolean)
  - `load_legal` (Boolean)

### Node 2: `Postgres: start_run` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:**
  ```sql
  SELECT * FROM public.start_run(
    $1::uuid,
    $2::text,
    $3::text,
    $4::text,
    $5::text
  );
  ```
- **Options → Query Replacement (Parameters):**
  `{{ [$json.run_id, $json.execution_id, $json.model_id, $json.prompt_version, $json.schema_version] }}`
- **Settings → On Error:** `Continue (using error output)` *(Important: prevents duplicate webhook deliveries from firing WF-06).*

### Node 3: `IF: Started OK?` (`IF`)
- **Condition:** `{{ $json.id }}` `String → is not empty`
- **False branch → Node 3b (`Edit Fields`):**
  - Mode: `Manual Mapping`, Include Other Input Fields: `OFF`
  - `started` (Boolean): `false`

### Node 4: `Postgres: get_run_documents` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:** `SELECT * FROM public.get_run_documents($1::uuid);`
- **Query Replacement:** `{{ [$('When Executed by Another Workflow').first().json.run_id] }}`
- **Settings → Always Output Data:** `ON`

### Node 5: `Aggregate: documents` (`Aggregate`)
- **Aggregate:** `All Item Data (Into a Single List)`
- **Put Output in Field:** `documents`

### Node 6: `IF: load_chunks?` (`IF`)
- **Condition:** `{{ $('When Executed by Another Workflow').first().json.load_chunks }}` `Boolean → is true`
- **True → Node 6a (`Postgres: get_run_chunks`):**
  - Query: `SELECT * FROM public.get_run_chunks($1::uuid, 2000, 0);`
  - Query Replacement: `{{ [$('When Executed by Another Workflow').first().json.run_id] }}`
  - Always Output Data: `ON`
  - → **Node 6b (`Aggregate: chunks`):** `All Item Data (Into a Single List)`, Put Output in Field: `chunks`.
- **False → Node 6c (`Edit Fields`):** `chunks` (Array): `{{ [] }}`.

### Node 7: `IF: load_notes?` (`IF`)
- **Condition:** `{{ $('When Executed by Another Workflow').first().json.load_notes }}` `Boolean → is true`
- **True → Node 7a (`Postgres: get_run_notes`):**
  - Query: `SELECT * FROM public.get_run_notes($1::uuid);`
  - Query Replacement: `{{ [$('When Executed by Another Workflow').first().json.run_id] }}`
  - Always Output Data: `ON`
  - → **Node 7b (`Aggregate: notes`):** `All Item Data (Into a Single List)`, Put Output in Field: `notes`.
- **False → Node 7c (`Edit Fields`):** `notes` (Array): `{{ [] }}`.

### Node 8: `IF: load_legal?` (`IF`)
- **Condition:** `{{ $('When Executed by Another Workflow').first().json.load_legal }}` `Boolean → is true`
- **True → Node 8a (`Postgres: get_run_legal_sources`):**
  - Query: `SELECT * FROM public.get_run_legal_sources($1::uuid);`
  - Query Replacement: `{{ [$('When Executed by Another Workflow').first().json.run_id] }}`
  - Always Output Data: `ON`
  - → **Node 8b (`Aggregate: legal_sources`):** `All Item Data (Into a Single List)`, Put Output in Field: `legal_sources`.
- **False → Node 8c (`Edit Fields`):** `legal_sources` (Array): `{{ [] }}`.

### Node 9: `Edit Fields: Assemble Output` (`Edit Fields (Set)`)
- **Include Other Input Fields:** `OFF`
- **Fields:**
  - `started` (Boolean): `true`
  - `run` (Object): `{{ $('Postgres: start_run').first().json }}`
  - `documents` (Array): `{{ ($('Aggregate: documents').first().json.documents ?? []).filter(d => d.document_id) }}`
  - `chunks` (Array): `{{ ($('When Executed by Another Workflow').first().json.load_chunks ? ($('Aggregate: chunks').first().json.chunks ?? []) : []).filter(c => c.chunk_id) }}`
  - `notes` (Array): `{{ ($('When Executed by Another Workflow').first().json.load_notes ? ($('Aggregate: notes').first().json.notes ?? []) : []).filter(n => n.note_id) }}`
  - `legal_sources` (Array): `{{ ($('When Executed by Another Workflow').first().json.load_legal ? ($('Aggregate: legal_sources').first().json.legal_sources ?? []) : []).filter(l => l.legal_source_id) }}`

---

## 4. Edge Cases & Testing

- **Empty result filter:** `.filter(x => x.<id_field>)` prevents n8n's `Always Output Data` empty object `[{}]` from appearing as a fake row when a run has 0 notes or 0 legal sources.
- **Test 1:** Create a `queued` run via `create_run` in Supabase, trigger SW-01 with `execution_id = 'test-exec-1'`, `load_chunks = true`. Confirm `runs.status = 'running'`, `runs.n8n_execution_id = 'test-exec-1'`, and `chunks` contains only selected files.
- **Test 2:** Run SW-01 a second time with the same `run_id`. Confirm it returns `{ "started": false }` without throwing.
