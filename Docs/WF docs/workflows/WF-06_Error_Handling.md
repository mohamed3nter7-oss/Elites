# WF-06: Global Error Handling & Backoff Retry

- **Exact n8n Workflow Name:** `WF-06 Error Handling`
- **Trigger:** `Error Trigger` (set as Error Workflow on `WF-01`, `WF-02A`, `WF-02B`, `WF-03`, `WF-04`, `WF-05`)
- **Credentials Required:** `Mashoora Supabase Postgres`, `Mashoora Webhook Secret`

---

## 1. Objective & Design Notes

- n8n's `Error Trigger` provides `execution.id`, `workflow.name`, and `execution.error.message` — **not** the original webhook body.
- Because `SW-01` (`start_run`) and `WF-01` (`start_document` / `touch_document_heartbeat`) store the parent `{{ $execution.id }}`, WF-06 resolves the failed job in one query via `public.find_execution_target($1)` (Migration 0002).
- `find_execution_target` automatically ignores runs already `succeeded` or `canceled` and documents already `ready` or `needs_review`.
- **Important Testing Rule:** n8n Error Workflows fire ONLY on real executions (triggered via webhook), NOT when clicking "Test workflow" in the editor.

---

## 2. Node Flow

```mermaid
flowchart LR
  E["1. Error Trigger"] --> F["2. Postgres: find_execution_target"]
  F --> I1{"3. IF: target_id exists?"}
  I1 -- "False" --> END0["Stop Quietly"]
  I1 -- "True" --> CL["4. Edit Fields: Classify Error & Safe Message"]
  CL --> I2{"5. IF: target_type === 'run'?"}
  I2 -- "False (document)" --> FD["6b. Postgres: fail_document"]
  I2 -- "True (run)" --> FR["6a. Postgres: fail_run"]
  FR --> I3{"7. IF: will_retry === true?"}
  I3 -- "True" --> WT["8. Wait (retry_after_seconds)"]
  WT --> SW["9. Switch: task_type"]
  SW --> WH["10. HTTP Request: Re-call Origin Webhook"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `Error Trigger` (`Error Trigger`)
- No parameters required.

### Node 2: `Postgres: find_execution_target` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:** `SELECT * FROM public.find_execution_target($1::text);`
- **Query Replacement:** `{{ [$json.execution.id] }}`
- **Settings → Always Output Data:** `ON`

### Node 3: `IF: target_id exists?` (`IF`)
- **Condition:** `{{ $json.target_id }}` `String → is not empty`
- False branch → stop quietly.

### Node 4: `Edit Fields: Classify Error & Safe Message` (`Edit Fields (Set)`)
- `target_type` (String): `{{ $json.target_type }}`
- `target_id` (String): `{{ $json.target_id }}`
- `task_type` (String): `{{ $json.task_type }}`
- `error_code` (String): `{{ $('Error Trigger').first().json.execution?.error?.name ?? 'workflow_error' }}`
- `error_kind` (String):
  `{{ /429|rate limit|timeout|ETIMEDOUT|ECONNRESET|EAI_AGAIN|502|503|504|Service Unavailable/i.test($('Error Trigger').first().json.execution?.error?.message ?? '') ? 'temporary' : 'permanent' }}`
- `safe_message` (String — **NEVER copies raw case text**, FR-L2):
  `{{ (/429|rate limit|timeout|ETIMEDOUT|ECONNRESET|EAI_AGAIN|502|503|504|Service Unavailable/i.test($('Error Trigger').first().json.execution?.error?.message ?? '')) ? 'Temporary service error. Retrying automatically.' : 'Processing failed. Please check the input or click Retry.' }}`

### Node 5: `IF: target_type === 'run'?` (`IF`)
- **Condition:** `{{ $json.target_type }}` `String → equals` `run`

### Node 6a (True — Run): `Postgres: fail_run`
- **Query:**
  ```sql
  SELECT public.fail_run(
    $1::uuid,
    $2::text,
    $3::text,
    $4::public.error_kind,
    3
  ) AS retry_info;
  ```
- **Query Replacement:** `{{ [$json.target_id, $json.error_code, $json.safe_message, $json.error_kind] }}`

### Node 6b (False — Document): `Postgres: fail_document`
- **Query:**
  ```sql
  SELECT public.fail_document($1::uuid, $2::text, $3::public.error_kind);
  ```
- **Query Replacement:** `{{ [$json.target_id, $json.safe_message, $json.error_kind] }}`

### Node 7: `IF: will_retry === true?` (`IF`)
- **Condition:** `{{ $json.retry_info.will_retry }}` `Boolean → is true`

### Node 8: `Wait` (`Wait`)
- **Resume:** `After Time Interval`
- **Wait Amount:** `{{ $json.retry_info.retry_after_seconds }}` *(30, 60, or 120 seconds)*
- **Wait Unit:** `Seconds`

### Node 9: `Switch: task_type` (`Switch`)
- Value: `{{ $('Edit Fields: Classify Error & Safe Message').first().json.task_type }}`
- Routes to webhook path:
  - `summary` → `/wf-02a-summary`
  - `timeline` → `/wf-02b-timeline`
  - `retrieval` → `/wf-03-retrieve`
  - `analysis` → `/wf-04-analyze`
  - `ask` → `/wf-05-ask`

### Node 10: `HTTP Request: Re-call Origin Webhook` (`HTTP Request`)
- **Method:** `POST`
- **URL:** `{{ $vars.N8N_WEBHOOK_BASE_URL + $json.webhook_path }}`
- **Authentication:** `Generic Credential Type` → `Header Auth` → `Mashoora Webhook Secret`
- **JSON Body:** `{ "run_id": "{{ $('Edit Fields: Classify Error & Safe Message').first().json.target_id }}" }`

---

## 4. Testing
1. Activate `WF-06 Error Handling` and assign it in Settings of `WF-02A Summary`.
2. Call `POST /wf-02a-summary` with a valid `queued` `run_id` while temporarily forcing an error inside WF-02A.
3. Confirm WF-06 fires, sets `runs.status = 'failed'`, writes `safe_message` with zero case text, and retries on temporary errors without duplicating outputs.
