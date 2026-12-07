# WF-07: Watchdog (Stale Runs & Documents Cleanup)

- **Exact n8n Workflow Name:** `WF-07 Watchdog`
- **Trigger:** `Schedule Trigger` (Every 5 minutes)
- **Credentials Required:** `Mashoora Supabase Postgres`
- **Workflow Settings → Error Workflow:** None

---

## 1. Objective

Closes the two liveness gaps where a job dies before reaching `WF-06`:
1. Runs stuck in `queued` (> 10 min) or `running` without heartbeat (> 30 min) → marked `failed` (`temporary`) via `public.fail_stale_runs(30, 10)`.
2. Documents stuck in `pending` (> 10 min) or `processing` without heartbeat (> 15 min) → marked `failed` (`temporary`) via `public.fail_stale_documents(15, 10)`.

Supabase Realtime immediately updates the lawyer's screen from a stuck spinner to **Failed + Retry**.

---

## 2. Node Flow

```mermaid
flowchart LR
  S["1. Schedule Trigger (Every 5 Min)"] --> R["2. Postgres: fail_stale_runs"]
  R --> D["3. Postgres: fail_stale_documents"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `Schedule Trigger` (`Schedule Trigger`)
- **Trigger Interval:** `Minutes`
- **Minutes Between Triggers:** `5`

### Node 2: `Postgres: fail_stale_runs` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:** `SELECT * FROM public.fail_stale_runs(30, 10) AS failed_run_id;`
- **Settings → Always Output Data:** `ON` *(so Node 3 always executes even when 0 stale runs are found!)*

### Node 3: `Postgres: fail_stale_documents` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:** `SELECT * FROM public.fail_stale_documents(15, 10) AS failed_document_id;`
- **Settings → Always Output Data:** `ON`

---

## 4. Testing
1. Insert a test `runs` row with `status = 'queued'` and `created_at = now() - interval '15 minutes'`, and a test `case_documents` row with `status = 'processing'` and `heartbeat_at = now() - interval '20 minutes'`.
2. Execute `WF-07 Watchdog` manually.
3. Confirm both rows flip to `status = 'failed'` with `error_kind = 'temporary'` and readable messages.
4. Activate `WF-07 Watchdog` toggle (`Active = ON`) so it runs automatically every 5 minutes.
