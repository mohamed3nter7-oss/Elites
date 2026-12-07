# SW-02: Model Call (Structured Output + Auto-Fix Retry)

- **Exact n8n Workflow Name:** `SW-02 Model Call`
- **Called By:** `WF-02A Summary`, `WF-02B Timeline`, `WF-04 Analysis`
- **Credentials Required:** `Mashoora OpenAI`
- **Workflow Settings → Error Workflow:** None (unrecoverable schema failure throws to parent → `WF-06 Error Handling`)

---

## 1. Objective & Contract

Single replaceable LLM gateway for deterministic JSON extraction tasks. Uses built-in **Basic LLM Chain** + **OpenAI Chat Model** + **Auto-fixing Output Parser** + **Structured Output Parser** (zero custom JSON-parsing Code nodes) to guarantee FR-D4 (1 automatic retry on malformed output).

### Input Contract
```json
{
  "system_prompt": "Arabic system prompt...",
  "user_prompt": "Formatted chunks / facts...",
  "model_id": "gpt-4o-mini",
  "schema_name": "summary_map | summary_merge | timeline_map | timeline_merge | analysis",
  "temperature": 0.1
}
```

### Output Contract
```json
{
  "ok": true,
  "parsed": { "...matches schema_name..." },
  "tokens_in": 1420,
  "tokens_out": 510
}
```

---

## 2. Node Flow

```mermaid
flowchart LR
  T["1. Execute Workflow Trigger"] --> SW["2. Switch: schema_name"]
  SW -- "summary_map" --> C1["3a. Basic LLM Chain (summary_map)"]
  SW -- "summary_merge" --> C2["3b. Basic LLM Chain (summary_merge)"]
  SW -- "timeline_map" --> C3["3c. Basic LLM Chain (timeline_map)"]
  SW -- "timeline_merge" --> C4["3d. Basic LLM Chain (timeline_merge)"]
  SW -- "analysis" --> C5["3e. Basic LLM Chain (analysis)"]
  C1 & C2 & C3 & C4 & C5 --> OUT["4. Edit Fields: Normalize Output"]
```

*(Each `Basic LLM Chain` has 2 sub-nodes attached: **OpenAI Chat Model** and **Auto-fixing Output Parser → Structured Output Parser**.)*

---

## 3. Node-by-Node Configuration

### Node 1: `When Executed by Another Workflow` (`Execute Workflow Trigger`)
- **Fields:** `system_prompt` (String), `user_prompt` (String), `model_id` (String), `schema_name` (String), `temperature` (Number).

### Node 2: `Switch: schema_name` (`Switch`)
- **Mode:** `Rules`
- **Value:** `{{ $json.schema_name }}`
- **5 Outputs:** `summary_map`, `summary_merge`, `timeline_map`, `timeline_merge`, `analysis`.
- **Fallback Output:** `Extra Output` → connect to a **Stop and Error** node (`Error Message`: `Unsupported schema_name: {{ $json.schema_name }}`).

### Nodes 3a–3e: `Basic LLM Chain` (5 identical chains, differing only in their `Structured Output Parser` schema)
- **Prompt Source:** `Define below`
- **Text (User Prompt):** `{{ $('When Executed by Another Workflow').first().json.user_prompt }}`
- **Messages → Add Message → System:** `{{ $('When Executed by Another Workflow').first().json.system_prompt }}`
- **Require Specific Output Format:** `ON`

#### Sub-node on each chain: `OpenAI Chat Model`
- **Credential:** `Mashoora OpenAI`
- **Model:** `{{ $('When Executed by Another Workflow').first().json.model_id }}`
- **Options → Temperature:** `{{ $('When Executed by Another Workflow').first().json.temperature ?? 0.1 }}`
- **Options → Response Format:** `json_object`
- **Settings → Retry On Fail:** `ON`, **Max Tries:** `3`, **Wait Between Tries (ms):** `2000` *(Tier-1 retry for 429/5xx)*.

#### Sub-node on each chain: `Auto-fixing Output Parser` → `Structured Output Parser`
- Attach the same `OpenAI Chat Model` to `Auto-fixing Output Parser` (gives the 1 automatic schema-fix retry required by FR-D4).
- **Schema Type in `Structured Output Parser`:** `Generate From JSON Example` (paste the exact JSON example for each branch below):

**Branch `summary_map` JSON Example:**
```json
{
  "partial_facts": [
    {
      "section": "facts",
      "claim_text": "نص الواقعة بالعربية",
      "data": {},
      "citations": [{ "kind": "document", "document_id": "00000000-0000-0000-0000-000000000000", "chunk_id": "00000000-0000-0000-0000-000000000000", "excerpt": "النص الحرفي من المستند" }]
    }
  ]
}
```

**Branch `summary_merge` JSON Example:**
*(Allowed `section` enum: `overview`, `facts`, `parties`, `charges`, `dates`, `places`, `amounts`, `other`. For `parties`, `data.role` MUST be one of `accused`, `victim`, `witness`, `arresting_officer`, `prosecutor`, `other`.)*
```json
{
  "overview": "ملخص عام للقضية بالعربية",
  "claims": [
    {
      "section": "parties",
      "ordinal": 0,
      "claim_text": "المتهم الأول: الاسم الكامل",
      "data": { "name": "الاسم الكامل", "role": "accused" },
      "citations": [{ "kind": "document", "document_id": "00000000-0000-0000-0000-000000000000", "chunk_id": "00000000-0000-0000-0000-000000000000", "excerpt": "النص الحرفي من المستند" }]
    }
  ]
}
```

**Branch `timeline_map` and `timeline_merge` JSON Example:**
*(Allowed `event_type`: `incident`, `arrest`, `search`, `police_report`, `prosecution_interrogation`, `detention_order`, `detention_renewal`, `referral`, `hearing`, `forensic_report`, `other`. Allowed `date_precision`: `exact`, `month`, `year`, `approximate`, `unknown`.)*
```json
{
  "events": [
    {
      "temp_id": "evt_1",
      "parent_temp_id": null,
      "event_type": "detention_order",
      "title": "أمر حبس احتياطي ٤ أيام",
      "description": "تفاصيل القرار بالعربية",
      "date_text": "١٥ مارس ٢٠٢٥",
      "date_start": "2025-03-15",
      "date_end": null,
      "date_precision": "exact",
      "detention_days": 4,
      "conflict_key": null,
      "citations": [{ "kind": "document", "document_id": "00000000-0000-0000-0000-000000000000", "chunk_id": "00000000-0000-0000-0000-000000000000", "excerpt": "النص الحرفي من المستند" }]
    }
  ]
}
```

**Branch `analysis` JSON Example:**
*(Allowed `section`: `facts_summary`, `parties`, `charges`, `contradictions`, `defense_points`, `missing_evidence`, `follow_up_questions`. Allowed `basis`: `explicit`, `inference`.)*
```json
{
  "items": [
    {
      "section": "contradictions",
      "ordinal": 0,
      "text": "تناقض بين ساعة الضبط في محضر الشرطة وأقوال الشاهد",
      "basis": "explicit",
      "citations": [
        { "kind": "document", "document_id": "00000000-0000-0000-0000-000000000000", "chunk_id": "00000000-0000-0000-0000-000000000000", "legal_source_id": null, "note_id": null, "excerpt": "النص الحرفي" }
      ]
    }
  ]
}
```

### Node 4: `Edit Fields: Normalize Output` (`Edit Fields (Set)`)
- **Include Other Input Fields:** `OFF`
- `ok` (Boolean): `true`
- `parsed` (Object): `{{ $json.output }}`
- `tokens_in` (Number): `{{ $json.tokenUsage?.promptTokens ?? 0 }}`
- `tokens_out` (Number): `{{ $json.tokenUsage?.completionTokens ?? 0 }}`

---

## 4. Testing
Run SW-02 manually with `schema_name = "summary_merge"`, `model_id = "gpt-4o-mini"`, and a short Arabic paragraph. Confirm `parsed.overview` and `parsed.claims[]` match the schema with zero parsing errors.
