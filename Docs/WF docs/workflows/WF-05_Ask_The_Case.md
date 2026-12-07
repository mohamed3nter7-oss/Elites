# WF-05: Ask The Case (Sole AI Agent Workflow — Uses `Supabase Vector Store` Tool)

- **Exact n8n Workflow Name:** `WF-05 Ask The Case`
- **Webhook Path:** `POST /wf-05-ask`
- **Triggered By:** Express (`POST /api/runs` with `task_type = 'ask'`, after Express inserts the user's `chat_messages` row) or `WF-06` retry
- **Calls Sub-Workflows:** `SW-01 Run Bootstrap`, `SW-03 Citations Validator`
- **Credentials Required:** `Mashoora Webhook Secret`, `Mashoora Supabase Postgres`, `Mashoora Supabase API`, `Mashoora OpenAI`
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`

---

## 1. Objective & Communication Contract

Answers a lawyer's question over ONLY the run's frozen files (and optionally accepted legal sources/notes) using n8n's built-in **AI Agent** node (showcased at the defense) with strictly **read-only, run-scoped tools**:
- **Tool 1:** Built-in `Supabase Vector Store` (`Retrieve Documents (As Tool for AI Agent)` → `match_case_chunks_n8n` from Migration 0003, hard-filtered to `run_id`).
- **Tool 2:** Built-in `Postgres` tool (`search_case_chunks_text` hard-bound to `run_id`).

If no passage supports the answer, returns `not_found = true` with zero guesswork (FR-I1).

### Inbound Webhook Payload
```json
{ "run_id": "uuid" }
```

---

## 2. Node Flow

```mermaid
flowchart LR
  W["1. Webhook (/wf-05-ask)"] --> SW1["2. Execute Sub-workflow: SW-01 Bootstrap"]
  SW1 --> I1{"3. IF: started?"}
  I1 -- "True" --> AG["4. AI Agent (OpenAI + Vector Store Tool + Postgres Tool + Structured Parser)"]
  AG --> INS["5. Postgres: Insert chat_messages (assistant)"]
  INS --> I2{"6. IF: not_found === false?"}
  I2 -- "True" --> SW3["7. Execute Sub-workflow: SW-03 Citations"] --> DONE["8. Postgres: complete_run"]
  I2 -- "False" --> DONE
```

---

## 3. Node-by-Node Configuration

### Node 1: `Webhook`
- **Path:** `wf-05-ask` · **Method:** `POST` · **Auth:** `Header Auth (Mashoora Webhook Secret)` · **Respond:** `Immediately`.

### Node 2: `Execute Sub-workflow: SW-01 Run Bootstrap`
- `run_id`: `{{ $json.body.run_id }}`
- `execution_id`: `{{ $execution.id }}`
- `model_id`: `gpt-4o-mini`
- `prompt_version`: `wf05-v1`
- `schema_version`: `1.0`
- `load_chunks`: `false` *(Agent retrieves relevant chunks via its tools!)*
- `load_notes`: `true`
- `load_legal`: `true`

### Node 3: `IF: started?` (`{{ $json.started === true }}`)

### Node 4: `AI Agent` *(Built-in Node)*
- **Source for Prompt (User Message):** `Define below`
- **Prompt (User Message):**
  ```
  السؤال: {{ $json.run.params.question }}

  المصادر القانونية المقبولة (إن وجدت):
  {{ ($json.legal_sources || []).map(l => `[LEGAL_SOURCE_ID: ${l.legal_source_id}] ${l.title} ${l.article_number ?? ''}: ${l.content}`).join('\n') || 'لا يوجد' }}

  ملاحظات المحامي المختارة (إن وجدت):
  {{ ($json.notes || []).map(n => `[NOTE_ID: ${n.note_id}] ${n.body}`).join('\n') || 'لا يوجد' }}
  ```
- **Options → System Message:**
  `أنت مساعد قانوني لمحامي دفاع جنائي مصري. أجب على سؤال المحامي باللغة العربية بالاعتماد حصرياً على نتائج أدوات البحث المتاحة لك في ملفات القضية المختارة. استخدم أداة البحث الدلالي أو الكلمات المفتاحية دائماً قبل الإجابة. إذا لم تجد دليلاً صريحاً في الملفات، أعد not_found = true مع عبارة "غير موجود في الملفات المحددة." ولا تخمّن أبداً. لكل معلومة أرفق document_id وchunk_id واقتباساً حرفياً من النص.`
- **Require Specific Output Format:** `ON`

#### Attached Sub-nodes to `AI Agent`:
1. **`OpenAI Chat Model`:**
   - Credential: `Mashoora OpenAI` · Model: `gpt-4o-mini` · Temperature: `0.1` · Retry On Fail: `ON` (3 tries, 2000ms).
2. **`Structured Output Parser`:** (Generate From JSON Example)
   ```json
   {
     "not_found": false,
     "answer": "الإجابة بالعربية استناداً إلى أوراق القضية",
     "citations": [
       {
         "kind": "document",
         "document_id": "00000000-0000-0000-0000-000000000000",
         "chunk_id": "00000000-0000-0000-0000-000000000000",
         "legal_source_id": null,
         "note_id": null,
         "excerpt": "النص الحرفي المقتبس"
       }
     ]
   }
   ```
3. **Tool 1 — `Supabase Vector Store`** *(Built-in Node)*:
   - Credential: `Mashoora Supabase API`
   - **Operation Mode:** `Retrieve Documents (As Tool for AI Agent)`
   - **Name:** `search_case_files_semantic`
   - **Description:** `Semantic search across the lawyer's selected case files. Returns matching passages with chunk_id, document_id, file_name, and page_number in metadata.`
   - **Table Name:** `document_chunks`
   - **Limit:** `12`
   - **Options → Query Name:** `match_case_chunks_n8n` *(from Migration 0003)*
   - **Options → Metadata Filter → Add Field:**
     - Name: `run_id`
     - Value: `{{ $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run.id }}`
     *(Hard-bound to `run_id`; the LLM cannot override this filter!)*
   - **Attached Sub-node → `Embeddings OpenAI`:** Credential `Mashoora OpenAI`, Model `text-embedding-3-small`, Dimensions `1536`.
4. **Tool 2 — `Postgres` (Tool)** *(Built-in Node)*:
   - Credential: `Mashoora Supabase Postgres`
   - **Description:** `Exact Arabic keyword search inside the selected case files for specific names, dates, or numbers.`
   - **Operation:** `Execute Query`
   - **Query:**
     ```sql
     SELECT chunk_id, document_id, file_name, page_number, content, quality
       FROM public.search_case_chunks_text(
         '{{ $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run.id }}'::uuid,
         $1::text,
         10
       );
     ```
   - **Query Parameters:** `{{ [$fromAI('query', 'Arabic keywords to search in the case files', 'string')] }}`

### Node 5: `Postgres: Insert chat_messages (assistant)`
```sql
INSERT INTO public.chat_messages (case_id, owner_id, run_id, role, content, not_found)
VALUES ($1::uuid, $2::uuid, $3::uuid, 'assistant', $4, $5::boolean)
RETURNING id;
```
Params: `{{ [run.case_id, run.owner_id, run.id, $json.output.answer, Boolean($json.output.not_found)] }}`

### Node 6–7: `IF: not_found === false?` → `Execute Sub-workflow: SW-03 Citations Validator`
- `target_type`: `chat_message`
- `items`: `{{ [{ target_id: $('Postgres: Insert chat_messages (assistant)').first().json.id, citations: $('AI Agent').first().json.output.citations ?? [] }] }}`

### Node 8: `Postgres: complete_run`
- Calls `complete_run` with `$('AI Agent').first().json.output`.

---

## 4. Testing
1. Ask a question answered in File A (selected) → confirm answer + valid citation in `public.citations`.
2. Ask a question whose answer exists ONLY in File B (unselected) → confirm `not_found = true` and zero leak of File B.
