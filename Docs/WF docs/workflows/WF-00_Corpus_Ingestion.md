# WF-00: Corpus Ingestion (Manual, One File Per Run)

- **Exact n8n Workflow Name:** `WF-00 Corpus Ingestion`
- **Trigger:** Manual Trigger (run once per verified legal corpus file)
- **Calls Sub-Workflows:** `SW-05 OCR Batch`, `SW-04 Embed Batch`
- **Credentials Required:** `Mashoora Supabase Postgres`, `Mashoora Supabase API`
- **Workflow Settings → Error Workflow:** None (manual admin workflow; inspect failures directly)

---

## 1. Objective & Scope

Ingests **one** file from `public.legal_source_files` (`treatment = 'index'` and `status <> 'unknown'`) stored in the private `legal-corpus` bucket, runs OCR via `SW-05`, splits legislation by article (`المادة`) or Cassation/doctrine by ruling/section, embeds via `SW-04`, and upserts into `public.legal_sources`.

**Build Strategy (MVP):** Start with a small, manually verified set of Penal Code & Criminal Procedure articles needed for the demo case, validate `find_legal_article` and WF-03 golden questions, then expand.

---

## 2. Node Flow

```mermaid
flowchart LR
  T["1. Manual Trigger"] --> S["2. Edit Fields: file_id & batch_size"]
  S --> P1["3. Postgres: Lock & Load legal_source_files"]
  P1 --> U["4. HTTP Request: Signed URL (legal-corpus)"]
  U --> C0["5. Code: Build Page Ranges"]
  C0 --> L1["6. Loop Over Items (1 range)"]
  L1 --> SW5["7. Execute Sub-workflow: SW-05 OCR Batch"]
  SW5 --> L1
  L1 -- "Done" --> C1["8. Code: Split by Article / Ruling"]
  C1 --> L2["9. Loop Over Items (50 chunks)"]
  L2 --> A1["10. Aggregate: texts[]"]
  A1 --> SW4["11. Execute Sub-workflow: SW-04 Embed Batch"]
  SW4 --> C2["12. Code: Attach Embeddings"]
  C2 --> P2["13. Postgres: Upsert legal_sources"]
  P2 --> L2
  L2 -- "Done" --> P3["14. Postgres: Mark File Indexed"]
```

---

## 3. Node-by-Node Configuration

### Node 1: `When clicking 'Execute workflow'` (`Manual Trigger`)

### Node 2: `Edit Fields: Target File` (`Edit Fields (Set)`)
- `file_id` (String): `<paste UUID from legal_source_files>`
- `batch_size` (Number): `10`
- `max_pages` (Number): `150` *(or exact `page_count` of the file)*

### Node 3: `Postgres: Lock & Load File` (`Postgres`)
- **Credential:** `Mashoora Supabase Postgres`
- **Operation:** `Execute Query`
- **Query:**
  ```sql
  UPDATE public.legal_source_files
     SET ingestion_status = 'processing'
   WHERE id = $1::uuid
     AND treatment = 'index'
     AND status <> 'unknown'
  RETURNING *;
  ```
- **Query Replacement:** `{{ [$json.file_id] }}`
- *(If 0 rows return, the file is excluded or has `status = 'unknown'` — workflow stops safely.)*

### Node 4: `HTTP Request: Signed URL` (`HTTP Request`)
- **Method:** `POST`
- **URL:** `{{ $vars.SUPABASE_URL }}/storage/v1/object/sign/legal-corpus/{{ $json.storage_path }}`
- **Authentication:** `Predefined Credential Type` → `Supabase API` → `Mashoora Supabase API`
- **Send Body:** `JSON` → `{ "expiresIn": 1800 }`

### Node 5: `Code: Build Page Ranges` (`Code` — JS)
```javascript
const file = $('Postgres: Lock & Load File').first().json;
const cfg = $('Edit Fields: Target File').first().json;
const signedPath = $input.first().json.signedURL;
const signed_url = `${$vars.SUPABASE_URL}/storage/v1${signedPath}`;
const total = file.page_count || cfg.max_pages;
const step = cfg.batch_size || 10;

const ranges = [];
for (let start = 1; start <= total; start += step) {
  ranges.push({
    json: {
      signed_url,
      start_page: start,
      end_page: Math.min(start + step - 1, total),
      mime_type: 'application/pdf'
    }
  });
}
return ranges;
```

### Node 6–7: `Loop Over Items` (Batch Size `1`) → `Execute Sub-workflow: SW-05 OCR Batch`
- **Workflow:** `SW-05 OCR Batch`
- **Inputs:** `signed_url`, `start_page`, `end_page`, `mime_type` mapped directly from `$json`.

### Node 8: `Code: Split by Article / Ruling` (`Code` — JS, runs after Loop 1 finishes)
```javascript
const file = $('Postgres: Lock & Load File').first().json;
const allPages = $input.all().flatMap(i => i.json.pages || []).sort((a, b) => a.page_number - b.page_number);

const chunks = [];
if (file.source_type === 'legislation') {
  // Tag page breaks so each article knows its starting source_page
  const combined = allPages.map(p => `\n<<<PAGE:${p.page_number}>>>\n${p.text}`).join('\n');
  const articleRegex = /(?:^|\n)\s*(?:المادة|مادة)\s*\(?\s*([٠-٩0-9]+(?:\s*مكرر(?:اً|ا)?(?:\s*[أ-ي])?)?)\s*\)?[\s:.-]*/g;
  const matches = [...combined.matchAll(articleRegex)];
  let currentPage = 1;

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : combined.length;
    const before = combined.slice(0, start);
    const pageHits = [...before.matchAll(/<<<PAGE:(\d+)>>>/g)];
    if (pageHits.length) currentPage = Number(pageHits[pageHits.length - 1][1]);

    const rawArticleNum = matches[i][1].trim();
    const content = combined.slice(start, end).replace(/<<<PAGE:\d+>>>/g, '').trim();
    if (content.length < 15) continue;

    chunks.push({
      json: {
        file_id: file.id,
        chunk_key: `${file.jurisdiction}-${file.law_number || 'LAW'}-${file.law_year || '0'}:art:${rawArticleNum}`,
        source_type: file.source_type,
        title: file.title,
        article_number: rawArticleNum,
        ruling_number: null,
        heading: `المادة ${rawArticleNum}`,
        content,
        source_page: currentPage
      }
    });
  }
} else {
  // Case law or doctrine: chunk per page on paragraph boundaries (<= 2800 chars)
  for (const p of allPages) {
    const paras = (p.text || '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    let buf = '', ord = 0;
    for (const para of paras) {
      if ((buf + '\n\n' + para).length > 2800 && buf) {
        chunks.push({ json: { file_id: file.id, chunk_key: `${file.id}:p${p.page_number}:${ord++}`, source_type: file.source_type, title: file.title, article_number: null, ruling_number: null, heading: null, content: buf, source_page: p.page_number } });
        buf = para;
      } else {
        buf = buf ? `${buf}\n\n${para}` : para;
      }
    }
    if (buf) {
      chunks.push({ json: { file_id: file.id, chunk_key: `${file.id}:p${p.page_number}:${ord++}`, source_type: file.source_type, title: file.title, article_number: null, ruling_number: null, heading: null, content: buf, source_page: p.page_number } });
    }
  }
}
return chunks;
```

### Node 9–13: `Loop Over Items` (Batch Size `50`) → `SW-04 Embed Batch` → `Postgres: Upsert legal_sources`
- **Node 10 (`Aggregate`):** Field `content` into array `texts`.
- **Node 11 (`Execute Sub-workflow: SW-04 Embed Batch`):** Input `texts = {{ $json.texts }}`.
- **Node 12 (`Code: Attach Embeddings`):** Zips the 50 loop items with `$json.embeddings[idx]`.
- **Node 13 (`Postgres: Upsert legal_sources`):**
  ```sql
  INSERT INTO public.legal_sources
    (file_id, chunk_key, source_type, title, article_number, ruling_number, heading, content, embedding, source_page)
  VALUES
    ($1::uuid, $2, $3::public.legal_source_type, $4, $5, $6, $7, $8, $9::extensions.vector(1536), $10::int)
  ON CONFLICT (file_id, chunk_key) DO UPDATE
    SET content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        source_page = EXCLUDED.source_page;
  ```
  *(Trigger `legal_sources_before_insert` inherits `jurisdiction`, `law_number`, `law_year`, `status`, `effective_from`, `effective_to` automatically.)*

### Node 14: `Postgres: Mark File Indexed`
```sql
UPDATE public.legal_source_files SET ingestion_status = 'indexed' WHERE id = $1::uuid;
```

---

## 4. Testing
1. Insert 1 test row in `legal_source_files` (`treatment = 'index'`, `status = 'in_force'`, `law_number = '58'`, `law_year = 1937`).
2. Run WF-00. Confirm `legal_sources` rows appear with non-null `embedding` and `ingestion_status = 'indexed'`.
3. Run `SELECT * FROM public.find_legal_article('58', 1937, '230');` and confirm exact article return.
