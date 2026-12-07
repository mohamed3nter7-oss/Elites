// Row shapes the browser reads under RLS (Schema v1.2). Keep select() column lists in sync.

export type DocStatus = "pending" | "processing" | "ready" | "needs_review" | "failed";
export type CaseStatus = "active" | "archived";
export type Language = "ar" | "en";

export interface CaseRow {
  id: string;
  title: string;
  case_number: string | null;
  court: string | null;
  description: string | null;
  status: CaseStatus;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  stage: CaseStage;
  /** Calendar date (YYYY-MM-DD) of the next session, if the lawyer set one. */
  next_hearing_date: string | null;
  stage_changed_at: string;
}

/** Where the case is in its life: separate from archiving, which only hides it. */
export type CaseStage = "active" | "deferred" | "finished";
export const CASE_STAGES: CaseStage[] = ["active", "deferred", "finished"];

export interface CaseListRow extends CaseRow {
  case_documents: { count: number }[];
}

export const CASE_COLUMNS =
  "id, title, case_number, court, description, status, created_at, updated_at, archived_at, stage, next_hearing_date, stage_changed_at";

export interface CaseDocument {
  id: string;
  case_id: string;
  file_name: string;
  mime_type: "application/pdf" | "image/jpeg" | "image/png";
  size_bytes: number;
  sha256: string | null;
  status: DocStatus;
  status_message: string | null;
  error_kind: "temporary" | "permanent" | null;
  attempt: number;
  page_count: number | null;
  pages_done: number;
  pages_flagged: number;
  uploaded_at: string;
  processed_at: string | null;
}

export const DOCUMENT_COLUMNS =
  "id, case_id, file_name, mime_type, size_bytes, sha256, status, status_message, error_kind, attempt, page_count, pages_done, pages_flagged, uploaded_at, processed_at";

export interface Profile {
  id: string;
  full_name: string | null;
  preferred_language: Language;
}

// ---- Runs (W2) -------------------------------------------------------------

export type TaskType = "summary" | "timeline" | "retrieval" | "analysis" | "ask";
export type RunStatus = "queued" | "running" | "succeeded" | "failed" | "canceled";

export interface RunRow {
  id: string;
  case_id: string;
  task_type: TaskType;
  status: RunStatus;
  progress: number | null;
  attempt: number;
  error_code: string | null;
  error_message: string | null;
  error_kind: "temporary" | "permanent" | null;
  params: Record<string, unknown>;
  parent_run_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
}

export const RUN_COLUMNS =
  "id, case_id, task_type, status, progress, attempt, error_code, error_message, error_kind, params, parent_run_id, created_at, started_at, finished_at, duration_ms";

export const ACTIVE_RUN_STATUSES: RunStatus[] = ["queued", "running"];

// ---- Review and citations ---------------------------------------------------

export type ReviewStatus = "ai_extracted" | "needs_review" | "confirmed" | "rejected";
export type ReviewFlag =
  | "no_citation"
  | "invalid_citation"
  | "conflicting_date"
  | "low_ocr_quality"
  | "handwritten_source"
  | "ambiguous_date";

export interface Citation {
  id: string;
  run_id: string;
  kind: "document" | "legal_source" | "note";
  event_id: string | null;
  summary_claim_id: string | null;
  analysis_item_id: string | null;
  chat_message_id: string | null;
  document_id: string | null;
  page_number: number | null;
  file_name: string | null;
  legal_source_id: string | null;
  note_id: string | null;
  quoted_excerpt: string | null;
}

export const CITATION_COLUMNS =
  "id, run_id, kind, event_id, summary_claim_id, analysis_item_id, chat_message_id, document_id, page_number, file_name, legal_source_id, note_id, quoted_excerpt";

// ---- Summary (S-06) -----------------------------------------------------------

export type SummarySection = "overview" | "facts" | "parties" | "charges" | "dates" | "places" | "amounts" | "other";
export type PartyRole = "accused" | "victim" | "witness" | "arresting_officer" | "prosecutor" | "other";

export interface CaseSummary {
  id: string;
  run_id: string;
  version: number;
  overview: string | null;
  edited_overview: string | null;
  created_at: string;
}

export const SUMMARY_COLUMNS = "id, run_id, version, overview, edited_overview, created_at";

export interface SummaryClaim {
  id: string;
  summary_id: string;
  section: SummarySection;
  ordinal: number;
  claim_text: string;
  data: Record<string, unknown>;
  edited_text: string | null;
  review_status: ReviewStatus;
  review_flags: ReviewFlag[];
}

export const CLAIM_COLUMNS =
  "id, summary_id, section, ordinal, claim_text, data, edited_text, review_status, review_flags";

// ---- Timeline (S-07) ------------------------------------------------------------

export type EventType =
  | "incident"
  | "arrest"
  | "search"
  | "police_report"
  | "prosecution_interrogation"
  | "detention_order"
  | "detention_renewal"
  | "referral"
  | "hearing"
  | "forensic_report"
  | "other";
export type DatePrecision = "exact" | "month" | "year" | "approximate" | "unknown";

export interface CaseEvent {
  id: string;
  run_id: string;
  parent_event_id: string | null;
  event_type: EventType;
  title: string;
  description: string | null;
  date_start: string | null;
  date_end: string | null;
  date_precision: DatePrecision;
  date_text: string | null;
  detention_days: number | null;
  conflict_group: string | null;
  review_status: ReviewStatus;
  review_flags: ReviewFlag[];
}

export const EVENT_COLUMNS =
  "id, run_id, parent_event_id, event_type, title, description, date_start, date_end, date_precision, date_text, detention_days, conflict_group, review_status, review_flags";

// ---- Viewer (S-08) ----------------------------------------------------------------

export type PageQuality = "ok" | "low_confidence" | "handwritten" | "unreadable";

export interface RunDocumentRef {
  document_id: string;
  file_name: string;
}

// ---- Notes (S-13) -------------------------------------------------------------------

export interface CaseNote {
  id: string;
  case_id: string;
  document_id: string | null;
  event_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

export const NOTE_COLUMNS = "id, case_id, document_id, event_id, body, created_at, updated_at";

// ---- Legal library and retrieval (S-09, S-10) -----------------------------------------
// Never select("*") here: legal_sources carries an embedding column the browser may not read.

export type CandidateBucket = "main" | "not_yet_in_force" | "doctrine";
export type LegalStatus = "in_force" | "not_yet_in_force" | "repealed" | "unknown";
export type LegalSourceType = "legislation" | "case_law" | "doctrine";

export interface LegalSourceFile {
  id: string;
  title: string;
  file_name: string;
  source_type: LegalSourceType;
  law_number: string | null;
  law_year: number | null;
  version_label: string | null;
  status: LegalStatus;
  effective_from: string | null;
  effective_to: string | null;
  status_note: string | null;
}

export const LEGAL_FILE_COLUMNS =
  "id, title, file_name, source_type, law_number, law_year, version_label, status, effective_from, effective_to, status_note";

export interface LegalSource {
  id: string;
  file_id: string;
  source_type: LegalSourceType;
  title: string;
  law_number: string | null;
  law_year: number | null;
  article_number: string | null;
  ruling_number: string | null;
  judicial_year: string | null;
  ruling_date: string | null;
  court: string | null;
  heading: string | null;
  principle_text: string | null;
  content: string;
  status: LegalStatus;
  effective_from: string | null;
  effective_to: string | null;
  source_page: number | null;
  legal_source_files?: LegalSourceFile | null;
}

export const LEGAL_SOURCE_COLUMNS =
  "id, file_id, source_type, title, law_number, law_year, article_number, ruling_number, judicial_year, ruling_date, court, heading, principle_text, content, status, effective_from, effective_to, source_page";

export interface LegalCandidate {
  id: string;
  run_id: string;
  legal_source_id: string;
  bucket: CandidateBucket;
  rank: number;
  score: number | null;
  accepted: boolean | null;
  decided_at: string | null;
  legal_sources: LegalSource | null;
}

export const CANDIDATE_COLUMNS = `id, run_id, legal_source_id, bucket, rank, score, accepted, decided_at, legal_sources(${LEGAL_SOURCE_COLUMNS})`;

/** Same rule as the database function legal_effective_status (status on a given day). */
export function effectiveLegalStatus(
  s: Pick<LegalSource, "status" | "effective_from" | "effective_to">,
  on: Date = new Date(),
): LegalStatus {
  const today = on.toISOString().slice(0, 10);
  if (s.status === "repealed") return "repealed";
  if (s.effective_to && s.effective_to < today) return "repealed";
  if (s.status === "not_yet_in_force" && s.effective_from && s.effective_from <= today) return "in_force";
  if (s.status === "in_force" && s.effective_from && s.effective_from > today) return "not_yet_in_force";
  return s.status;
}

/** An article found by GET /api/legal/article. */
export interface ArticleMatch {
  legal_source_id: string;
  title: string;
  article_number: string;
  content: string;
  status: LegalStatus;
  effective_from: string | null;
  source_page: number | null;
}

// ---- Analysis (S-11) ------------------------------------------------------------------

export type AnalysisSection =
  | "facts_summary"
  | "parties"
  | "charges"
  | "contradictions"
  | "defense_points"
  | "missing_evidence"
  | "follow_up_questions";
export type AnalysisBasis = "explicit" | "inference";

export interface AnalysisItem {
  id: string;
  run_id: string;
  section: AnalysisSection;
  ordinal: number;
  text: string;
  basis: AnalysisBasis;
  review_status: ReviewStatus;
  review_flags: ReviewFlag[];
}

export const ANALYSIS_COLUMNS = "id, run_id, section, ordinal, text, basis, review_status, review_flags";

// ---- Ask (S-12) -------------------------------------------------------------------------

export interface ChatMessage {
  id: string;
  run_id: string | null;
  role: "user" | "assistant";
  content: string;
  not_found: boolean;
  review_flags: ReviewFlag[];
  created_at: string;
}

export const CHAT_COLUMNS = "id, run_id, role, content, not_found, review_flags, created_at";

// ---- History (S-14) ----------------------------------------------------------------------

export interface RunHistoryRow {
  run_id: string;
  task_type: TaskType;
  status: RunStatus;
  attempt: number;
  params: Record<string, unknown>;
  model_id: string | null;
  prompt_version: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  error_code: string | null;
  error_message: string | null;
  documents: RunDocumentRef[];
  note_count: number;
  legal_source_count: number;
}

export const RUN_HISTORY_COLUMNS =
  "run_id, task_type, status, attempt, params, model_id, prompt_version, created_at, started_at, finished_at, duration_ms, error_code, error_message, documents, note_count, legal_source_count";

// ---- Library requests ---------------------------------------------------------

export type LibraryRequestKind = "law" | "cassation" | "book" | "other";
export type LibraryRequestStatus = "pending" | "in_review" | "added" | "rejected";

export interface LibraryRequest {
  id: string;
  kind: LibraryRequestKind;
  title: string;
  law_number: string | null;
  law_year: number | null;
  source_url: string | null;
  details: string | null;
  attachment_name: string | null;
  attachment_size: number | null;
  status: LibraryRequestStatus;
  admin_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export const LIBRARY_REQUEST_COLUMNS =
  "id, kind, title, law_number, law_year, source_url, details, attachment_name, attachment_size, status, admin_note, reviewed_at, created_at, updated_at";

/** Admin view: the request plus who sent it. */
export interface AdminLibraryRequest extends LibraryRequest {
  owner_id: string;
  requester_name: string | null;
  requester_email: string | null;
}

// ---- Legal library (admin) ------------------------------------------------------

export type IngestionStatus = "not_started" | "queued" | "processing" | "indexed" | "failed";

export interface LibraryFile {
  id: string;
  file_name: string;
  title: string | null;
  source_type: LegalSourceType;
  law_number: string | null;
  law_year: number | null;
  status: LegalStatus;
  effective_from: string | null;
  treatment: "index" | "exclude" | string;
  page_count: number | null;
  storage_path: string | null;
  ingestion_status: IngestionStatus;
  ingestion_message: string | null;
  ingestion_started_at: string | null;
  ingested_at: string | null;
  article_count: number | null;
  library_request_id: string | null;
  created_at: string;
  updated_at: string;
}
