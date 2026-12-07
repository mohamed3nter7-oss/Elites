# Mashoora.ai — Architecture Diagram

Version 1.1 · 3 December 2026 · Companion to Mashoora_Architecture_v1.1.md

The diagrams below use Mermaid. They render directly on GitHub, GitLab, Notion, Obsidian, and in VS Code with a Mermaid preview extension. To get an image, paste the code into https://mermaid.live and export PNG or SVG.

## Diagram 1: Components — Express is the only door between the browser and n8n

```mermaid
flowchart TB
  WEB["<b>Web app (C-01)</b><br/>React on Vercel, source viewer"]
  EXP["<b>Express API (C-02)</b><br/>token and ownership checks"]
  N8N["<b>n8n workflows (C-03)</b><br/>WF-00 to WF-07, SW-01 to SW-05"]
  PROV["<b>AI providers (C-07)</b><br/>OCR, LLM and embeddings"]

  subgraph SUPA["Supabase"]
    AUTH["<b>Auth and Realtime (C-06)</b><br/>sessions, live run and file status under RLS"]
    DB["<b>PostgreSQL and pgvector (C-04)</b><br/>tables with row-level security<br/>run state machine, citation checks<br/>search and lifecycle functions"]
    STO["<b>Private storage (C-05)</b><br/>originals and legal corpus files"]
  end

  WEB -->|"POST /api/runs"| EXP
  EXP -->|"run_id and secret"| N8N
  N8N -->|"signed URLs, pages and prompts"| PROV
  WEB -->|"reads under RLS, Realtime, upload"| SUPA
  EXP -->|"create_run, signed links"| SUPA
  N8N -->|"RPC with service-role key"| SUPA

  style EXP fill:#e6f0ff,stroke:#2b6cb0,stroke-width:2px
```

Reading the diagram: arrows show who calls whom. The browser reads Supabase under row-level security and starts every task through Express; it never holds the service-role key or the n8n address. n8n receives only a `run_id` or `document_id` and reads the frozen file list from the database.

## Diagram 2: The run pattern — what happens when the lawyer starts an AI task

```mermaid
sequenceDiagram
  autonumber
  actor L as Lawyer
  participant W as Web app (C-01)
  participant E as Express (C-02)
  participant D as Supabase database (C-04)
  participant N as n8n workflow (C-03)

  L->>W: Tick files, click start
  W->>E: POST /api/runs (user token, selected IDs)
  E->>D: create_run (owner from the verified token)
  D-->>E: run_id (selection frozen)
  E->>N: Webhook {run_id} + shared secret
  E-->>W: 202 {run_id}
  Note over E,N: If the n8n call fails, Express marks the run failed (temporary) so the UI shows Retry
  N->>D: SW-01: start_run (with parent execution.id)
  N->>D: SW-01: get_run_* (frozen inputs only)
  loop each batch
    N->>N: SW-02 model call (HTTP Retry On Fail), manual check, SW-03 validate_citations
    N->>D: set_run_progress, write outputs
  end
  N->>D: complete_run
  D-->>W: Realtime: run status and progress
  W->>D: Read results under row-level security
  W-->>L: Result with clickable citations
  Note over N,D: On unhandled error, WF-06 resolves run via find_execution_target(execution.id), calls fail_run, and retries up to 3 attempts
  Note over N,D: WF-07 Watchdog (every 5 min) calls fail_stale_runs for stuck queued/running runs
```

## Diagram 3: Document ingestion (WF-01 — single batch per execution, OCR all pages)

```mermaid
sequenceDiagram
  autonumber
  actor L as Lawyer
  participant W as Web app
  participant S as Private storage
  participant E as Express
  participant N as n8n WF-01 (batch execution)
  participant O as SW-05 OCR & SW-04 Embed
  participant D as Supabase database

  L->>W: Choose files
  W->>S: Upload original to {owner}/{case}/{document}/{file}
  W->>E: POST /api/documents
  E->>D: Insert file row (Pending), checks type, size, ownership
  E->>N: Webhook /wf-01-ingest {document_id} + shared secret
  alt First batch (Pending or Failed)
    N->>D: start_document (document_id, page_count, execution.id)
  else Chained batch (Processing)
    N->>D: touch_document_heartbeat (document_id, execution.id)
  end
  N->>S: Request short-lived signed URL
  N->>O: SW-05 OCR batch (signed URL + page range)
  O-->>N: Per-page text, confidence, handwriting flag
  N->>O: SW-04 Embed chunks
  N->>D: Upsert document_pages and document_chunks
  D-->>W: Realtime: pages_done, pages_flagged
  alt More pages remain
    N->>N: Self-call /wf-01-ingest {document_id, next_page}
  else Final batch done
    N->>D: finalize_document (Ready, Needs Review or Failed)
    D-->>W: Realtime: final file status
  end
  Note over N,D: WF-07 Watchdog (every 5 min) calls fail_stale_documents for stuck pending/processing files
```
