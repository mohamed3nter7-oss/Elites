# WF-02B: Chronological Timeline

- **Exact n8n Workflow Name:** `WF-02B Timeline`
- **Webhook Path:** `POST /wf-02b-timeline`
- **Triggered By:** Express (`POST /api/runs` with `task_type = 'timeline'`) or `WF-06` retry
- **Calls Sub-Workflows:** `SW-01 Run Bootstrap`, `SW-02 Model Call`, `SW-03 Citations Validator`
- **Credentials Required:** `Mashoora Webhook Secret`, `Mashoora Supabase Postgres`
- **Workflow Settings → Error Workflow:** `WF-06 Error Handling`

---

## 1. Objective & Communication Contract

Extracts chronological criminal case events (`case_events`) from frozen run files, normalizes Arabic dates (Arabic-Indic digits & Arabic month names), preserves conflicting dates side-by-side (`conflict_group`), links `detention_renewal` events to their `detention_order` (`parent_event_id`), and validates citations via `SW-03`.

### Inbound Webhook Payload
```json
{ "run_id": "uuid" }
```

---

## 2. Node Flow

```mermaid
flowchart LR
  W["1. Webhook (/wf-02b-timeline)"] --> SW1["2. Execute Sub-workflow: SW-01 Bootstrap"]
  SW1 --> I1{"3. IF: started?"}
  I1 -- "True" --> B["4. Code: Group Chunks (~20-Page Batches)"]
  B --> L["5. Loop Over Items"]
  L --> SW2M["6. Execute Sub-workflow: SW-02 (timeline_map)"]
  SW2M --> PR["7. Postgres: set_run_progress"]
  PR --> L
  L -- "Done" --> AGG["8. Aggregate"]
  AGG --> SW2F["9. Execute Sub-workflow: SW-02 (timeline_merge)"]
  SW2F --> C1["10. Code: Normalize Dates, UUIDs, Parents, Conflicts"]
  C1 --> SO["11. Split Out: events (parents first)"]
  SO --> INS["12. Postgres: Insert case_events"]
  INS --> A2["13. Aggregate"]
  A2 --> SW3["14. Execute Sub-workflow: SW-03 Citations"]
  SW3 --> DONE["15. Postgres: complete_run"]
```

---

## 3. Node-by-Node Configuration

### Nodes 1–8: Identical to `WF-02A Summary` except:
- **Node 1 Webhook Path:** `wf-02b-timeline`
- **Node 2 SW-01:** `prompt_version = 'wf02b-v1'`
- **Node 6 SW-02:** `schema_name = 'timeline_map'`
  - `system_prompt`:
    `استخرج جميع الوقائع والإجراءات الجنائية مع تواريخها من المقاطع المرفقة فقط باللغة العربية. الأنواع المسموحة: incident, arrest, search, police_report, prosecution_interrogation, detention_order, detention_renewal, referral, hearing, forensic_report, other. إذا اختلف مستندان في تاريخ أو رواية نفس الحدث، أخرجهما كحدثين منفصلين بنفس conflict_key ولا تدمجهما. اربط تجديد الحبس (detention_renewal) بأمر الحبس الأصلي عبر parent_temp_id. أرفق document_id وchunk_id واقتباساً حرفياً لكل حدث.`

### Node 9: `Execute Sub-workflow: SW-02 (timeline_merge)`
- `schema_name`: `timeline_merge`
- `model_id`: `gpt-4o-mini`
- `system_prompt`:
  `ادمج الأحداث الجزئية في جدول زمني موحد مع الحفاظ على كل الأحداث المتعارضة كأحداث منفصلة تحمل نفس conflict_key (لا تدمج التواريخ المتعارضة أبداً). حافظ على parent_temp_id لتجديدات الحبس، وعلى جميع الاستشهادات الحرفية كما هي.`

### Node 10: `Code: Normalize Dates, UUIDs, Parents & Conflicts` (`Code` — JS)
```javascript
const crypto = require('crypto');
const run = $('Execute Sub-workflow: SW-01 Run Bootstrap').first().json.run;
const parsed = $('Execute Sub-workflow: SW-02 (timeline_merge)').first().json.parsed;

const MONTHS = {
  'يناير': '01', 'فبراير': '02', 'مارس': '03', 'أبريل': '04', 'ابريل': '04',
  'مايو': '05', 'يونيو': '06', 'يوليو': '07', 'أغسطس': '08', 'اغسطس': '08',
  'سبتمبر': '09', 'أكتوبر': '10', 'اكتوبر': '10', 'نوفمبر': '11', 'ديسمبر': '12'
};
const toAsciiDigits = s => String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

function parseDate(iso, raw) {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const txt = toAsciiDigits(raw).trim();
  let m = txt.match(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  m = txt.match(/(\d{1,2})\s+([\u0621-\u064A]+)\s+(\d{4})/);
  if (m && MONTHS[m[2]]) return `${m[3]}-${MONTHS[m[2]]}-${m[1].padStart(2,'0')}`;
  return null;
}

const rawEvents = parsed.events || [];
const tempToUuid = {};
const conflictKeyCounts = {};
const conflictKeyToUuid = {};

for (const e of rawEvents) {
  if (e.temp_id) tempToUuid[e.temp_id] = crypto.randomUUID();
  if (e.conflict_key) conflictKeyCounts[e.conflict_key] = (conflictKeyCounts[e.conflict_key] || 0) + 1;
}
for (const [k, cnt] of Object.entries(conflictKeyCounts)) {
  if (cnt >= 2) conflictKeyToUuid[k] = crypto.randomUUID(); // only valid if >=2 events conflict
}

const rows = [];
const citationItems = [];

for (const e of rawEvents) {
  const id = (e.temp_id && tempToUuid[e.temp_id]) ? tempToUuid[e.temp_id] : crypto.randomUUID();
  const parent_event_id = (e.parent_temp_id && tempToUuid[e.parent_temp_id] && tempToUuid[e.parent_temp_id] !== id)
    ? tempToUuid[e.parent_temp_id] : null;
  const date_start = parseDate(e.date_start, e.date_text);
  const date_end = parseDate(e.date_end, null);
  const precision = date_start ? (e.date_precision || 'exact') : 'unknown';
  const review_flags = (!date_start && e.date_text) ? ['ambiguous_date'] : [];

  rows.push({
    id, case_id: run.case_id, owner_id: run.owner_id, run_id: run.id,
    parent_event_id,
    event_type: e.event_type || 'other',
    title: e.title || 'حدث غير معنون',
    description: e.description ?? null,
    date_start,
    date_end: (date_end && date_start && date_end >= date_start) ? date_end : null,
    date_precision: precision,
    date_text: e.date_text ?? null,
    detention_days: (Number.isInteger(e.detention_days) && e.detention_days > 0) ? e.detention_days : null,
    conflict_group: (e.conflict_key && conflictKeyToUuid[e.conflict_key]) ? conflictKeyToUuid[e.conflict_key] : null,
    review_status: review_flags.length ? 'needs_review' : 'ai_extracted',
    review_flags
  });
  citationItems.push({ target_id: id, citations: e.citations || [] });
}

// Sort parents BEFORE children so FK (parent_event_id, run_id) succeeds on insert
rows.sort((a, b) => (a.parent_event_id ? 1 : 0) - (b.parent_event_id ? 1 : 0));

return [{ json: { rows, citationItems, parsed } }];
```

### Node 11–13: `Split Out (rows)` → `Postgres: Insert case_events` (`Map Automatically`) → `Aggregate`

### Node 14: `Execute Sub-workflow: SW-03 Citations Validator`
- `target_type`: `event`
- `items`: `{{ $('Code: Normalize Dates, UUIDs, Parents & Conflicts').first().json.citationItems }}`

### Node 15: `Postgres: complete_run`
- Calls `complete_run` (which automatically adds `conflicting_date`, `no_citation`, `low_ocr_quality`, and `handwritten_source` flags!).

---

## 4. Testing
Run on a case with 2 documents giving different arrest dates and a detention order + renewal. Confirm both arrest events share a `conflict_group` UUID, carry `conflicting_date` flag, and the renewal's `parent_event_id` points to the detention order.
