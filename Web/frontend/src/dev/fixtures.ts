// Development-only sample data for /__dev/preview. Fictional case; never shipped
// (the route and this module are excluded from production builds).
import type {
  AnalysisItem,
  CaseDocument,
  CaseEvent,
  CaseNote,
  CaseRow,
  CaseSummary,
  ChatMessage,
  Citation,
  LegalCandidate,
  LegalSource,
  LegalSourceFile,
  RunDocumentRef,
  RunHistoryRow,
  RunRow,
  SummaryClaim,
} from "@/lib/types";

export const DEV_CASE_ID = "00000000-0000-4000-8000-00000000ca5e";
const RUN_SUMMARY = "00000000-0000-4000-8000-0000000005a1";
const RUN_TIMELINE = "00000000-0000-4000-8000-0000000007a1";
const DOC_POLICE = "00000000-0000-4000-8000-00000000d0c1";
const DOC_PROSEC = "00000000-0000-4000-8000-00000000d0c2";
const DOC_LAB = "00000000-0000-4000-8000-00000000d0c3";
const DOC_NEW = "00000000-0000-4000-8000-00000000d0c4";
const DOC_PROC = "00000000-0000-4000-8000-00000000d0c5";
const DOC_FAIL = "00000000-0000-4000-8000-00000000d0c6";

const now = Date.now();
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

export const devCase: CaseRow = {
  id: DEV_CASE_ID,
  title: "قضية حيازة مواد مخدرة – المتهم س.",
  case_number: "١٢٣٤ لسنة ٢٠٢٦ جنح",
  court: "محكمة جنح مدينة نصر",
  description: null,
  status: "active",
  created_at: ago(60 * 24 * 10),
  updated_at: ago(60),
  archived_at: null,
  stage: "deferred",
  next_hearing_date: new Date(now + 3 * 86_400_000).toISOString().slice(0, 10),
  stage_changed_at: ago(60 * 24 * 2),
};

function doc(id: string, name: string, extra: Partial<CaseDocument>): CaseDocument {
  return {
    id,
    case_id: DEV_CASE_ID,
    file_name: name,
    mime_type: "application/pdf",
    size_bytes: 1_250_000,
    sha256: null,
    status: "ready",
    status_message: null,
    error_kind: null,
    attempt: 1,
    page_count: 12,
    pages_done: 12,
    pages_flagged: 0,
    uploaded_at: ago(60 * 24 * 5),
    processed_at: ago(60 * 24 * 5),
    ...extra,
  };
}

export const devDocuments: CaseDocument[] = [
  doc(DOC_NEW, "مذكرة الدفاع الأولى.pdf", { uploaded_at: ago(30), page_count: 4, pages_done: 4 }),
  doc(DOC_PROC, "صورة تحقيقات النيابة – الجزء الثاني.pdf", {
    status: "processing",
    page_count: 20,
    pages_done: 7,
    uploaded_at: ago(10),
  }),
  doc(DOC_FAIL, "صورة ضوئية لأمر الإحالة.jpg", {
    status: "failed",
    mime_type: "image/jpeg",
    page_count: 1,
    pages_done: 0,
    uploaded_at: ago(20),
  }),
  doc(DOC_POLICE, "محضر الضبط والتفتيش.pdf", { page_count: 3, pages_done: 3 }),
  doc(DOC_PROSEC, "تحقيقات النيابة العامة.pdf", { status: "needs_review", page_count: 3, pages_done: 3, pages_flagged: 2 }),
  doc(DOC_LAB, "تقرير المعمل الكيماوي.pdf", { page_count: 2, pages_done: 2 }),
];

function run(id: string, task: RunRow["task_type"], extra: Partial<RunRow>): RunRow {
  return {
    id,
    case_id: DEV_CASE_ID,
    task_type: task,
    status: "succeeded",
    progress: 100,
    attempt: 1,
    error_code: null,
    error_message: null,
    error_kind: null,
    params: {},
    parent_run_id: null,
    created_at: ago(60 * 24 * 2),
    started_at: ago(60 * 24 * 2),
    finished_at: ago(60 * 24 * 2 - 3),
    duration_ms: 180_000,
    ...extra,
  };
}

const RUN_RETRIEVAL = "00000000-0000-4000-8000-0000000003e1";
const RUN_ANALYSIS = "00000000-0000-4000-8000-0000000004a1";
const RUN_ASK1 = "00000000-0000-4000-8000-0000000005b1";
const RUN_ASK2 = "00000000-0000-4000-8000-0000000005b2";
const RUN_ASK3 = "00000000-0000-4000-8000-0000000005b3";
const RUN_ASK4 = "00000000-0000-4000-8000-0000000005b4";
const SUMMARY_ID = "00000000-0000-4000-8000-00000000c0de";

// Newest first, as useCaseRuns returns them.
export const devRuns: RunRow[] = [
  run(RUN_ASK4, "ask", { status: "running", progress: 40, created_at: ago(1), started_at: ago(1), finished_at: null, duration_ms: null }),
  run(RUN_ASK3, "ask", {
    status: "failed",
    created_at: ago(30),
    error_code: "dispatch_failed",
    error_message: "The AI service could not be reached.",
    duration_ms: 1_200,
  }),
  run(RUN_ASK2, "ask", { created_at: ago(60 * 2), duration_ms: 14_000 }),
  run(RUN_ASK1, "ask", { created_at: ago(60 * 3), duration_ms: 18_500 }),
  run(RUN_ANALYSIS, "analysis", { created_at: ago(60 * 20), duration_ms: 154_000, params: { analysis_type: "criminal_defense" } }),
  run(RUN_RETRIEVAL, "retrieval", { created_at: ago(60 * 24), duration_ms: 41_000, params: { summary_id: SUMMARY_ID } }),
  run(RUN_SUMMARY, "summary", {}),
  run(RUN_TIMELINE, "timeline", {}),
];

export const devRunCards: RunRow[] = [
  run("00000000-0000-4000-8000-0000000000a1", "summary", { status: "queued", progress: 0, started_at: null, created_at: ago(1) }),
  run("00000000-0000-4000-8000-0000000000a2", "summary", { status: "running", progress: 45, started_at: ago(2) }),
  run("00000000-0000-4000-8000-0000000000a3", "timeline", {
    status: "failed",
    attempt: 2,
    error_code: "dispatch_failed",
    error_message: "The AI service could not be reached. Use Retry to try again.",
  }),
];

let citeSeq = 0;
function cite(owner: { claim?: string; event?: string }, docId: string, file: string, page: number, excerpt: string): Citation {
  citeSeq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(citeSeq).padStart(12, "0")}`,
    run_id: owner.claim ? RUN_SUMMARY : RUN_TIMELINE,
    kind: "document",
    event_id: owner.event ?? null,
    summary_claim_id: owner.claim ?? null,
    analysis_item_id: null,
    chat_message_id: null,
    document_id: docId,
    page_number: page,
    file_name: file,
    legal_source_id: null,
    note_id: null,
    quoted_excerpt: excerpt,
  };
}

function claim(
  id: string,
  section: SummaryClaim["section"],
  ordinal: number,
  text: string,
  extra: Partial<SummaryClaim> = {},
): SummaryClaim {
  return {
    id: `00000000-0000-4000-8000-0000000c${id.padStart(4, "0")}`,
    summary_id: "00000000-0000-4000-8000-00000000c0de",
    section,
    ordinal,
    claim_text: text,
    data: {},
    edited_text: null,
    review_status: "ai_extracted",
    review_flags: [],
    ...extra,
  };
}

export const devSummary = {
  overview:
    "تتعلق القضية بضبط المتهم (س.) بتاريخ ١٢ مارس ٢٠٢٦ أثناء تفتيش سيارته بكمين مروري، وبحوزته كمية من مادة يُشتبه في أنها مخدرة. أُحيل المتهم إلى النيابة العامة التي أمرت بحبسه احتياطيًا، ثم جُدد الحبس مرتين قبل إحالة الدعوى إلى محكمة الجنح.",
  claims: [
    claim("1", "parties", 0, "المتهم الأول، ضُبط بالسيارة وأنكر علمه بالمضبوطات.", { data: { role: "accused", name: "س. م. ع." } }),
    claim("2", "parties", 1, "محرر محضر الضبط ورئيس قوة الكمين.", { data: { role: "arresting_officer", name: "النقيب ح. ر." } }),
    claim("3", "parties", 2, "شاهد الإثبات الثاني، أحد أفراد القوة.", {
      data: { role: "witness", name: "أمين الشرطة ك. ف." },
      review_flags: ["handwritten_source"],
    }),
    claim("4", "parties", 3, "باشرت التحقيق وأمرت بالحبس الاحتياطي.", { data: { role: "prosecutor", name: "نيابة مدينة نصر" } }),
    claim("5", "facts", 0, "استوقف الكمين سيارة المتهم للاشتباه، وعُثر بعد تفتيشها على لفافة تحتوي على مادة داكنة اللون.", {
      edited_text:
        "استوقف الكمين سيارة المتهم للاشتباه، وعُثر بعد تفتيشها على لفافة تحتوي على مادة داكنة اللون. (لم يُذكر في المحضر إذن النيابة بالتفتيش.)",
    }),
    claim("6", "facts", 1, "أنكر المتهم في تحقيقات النيابة صلته بالمضبوطات وقرر أن السيارة مملوكة لشقيقه.", {
      review_flags: ["low_ocr_quality"],
    }),
    claim("7", "facts", 2, "قرر الضابط أن المتهم حاول الفرار عند الاستيقاف.", { review_flags: ["no_citation"] }),
    claim("8", "charges", 0, "حيازة جوهر مخدر بقصد التعاطي – المادة ٣٧ من القانون ١٨٢ لسنة ١٩٦٠."),
    claim("9", "dates", 0, "تاريخ الضبط: ١٢ مارس ٢٠٢٦، الساعة الحادية عشرة مساءً تقريبًا."),
    claim("10", "places", 0, "كمين طريق النصر أمام مدخل المنطقة السادسة."),
    claim("11", "amounts", 0, "لفافة وزنها ٣٫٢ جرام قائم، ومبلغ ٤٥٠ جنيهًا وهاتف محمول."),
  ],
};

const C = devSummary.claims;
export const devSummaryCitations: Citation[] = [
  cite({ claim: C[0].id }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 1, "سُئل المتهم فأنكر ما نُسب إليه"),
  cite({ claim: C[1].id }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 1, "أنا النقيب ح. ر. رئيس قوة الكمين"),
  cite({ claim: C[2].id }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 2, "وبسؤال أمين الشرطة ك. ف. شهد بأنه"),
  cite({ claim: C[3].id }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 3, "أمرنا بحبس المتهم أربعة أيام احتياطيًا"),
  cite({ claim: C[4].id }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 1, "وبتفتيش السيارة عثرنا على لفافة"),
  cite({ claim: C[4].id }, DOC_LAB, "تقرير المعمل الكيماوي.pdf", 1, "اللفافة تحتوي على مادة داكنة"),
  cite({ claim: C[5].id }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 2, "السيارة دي بتاعة أخويا"),
  cite({ claim: C[7].id }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 3, "بتهمة حيازة جوهر مخدر بقصد التعاطي"),
  cite({ claim: C[8].id }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 1, "إنه في يوم ١٢ / ٣ / ٢٠٢٦ الساعة ١١ مساءً"),
  cite({ claim: C[9].id }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 1, "بكمين طريق النصر"),
  cite({ claim: C[10].id }, DOC_LAB, "تقرير المعمل الكيماوي.pdf", 2, "الوزن القائم ٣٫٢ جرام"),
];

export const devSummaryDocuments = [
  { document_id: DOC_PROSEC, file_name: "تحقيقات النيابة العامة.pdf" },
  { document_id: DOC_LAB, file_name: "تقرير المعمل الكيماوي.pdf" },
  { document_id: DOC_POLICE, file_name: "محضر الضبط والتفتيش.pdf" },
];

function event(id: string, extra: Partial<CaseEvent> & Pick<CaseEvent, "event_type" | "title">): CaseEvent {
  return {
    id: `00000000-0000-4000-8000-0000000e${id.padStart(4, "0")}`,
    run_id: RUN_TIMELINE,
    parent_event_id: null,
    description: null,
    date_start: null,
    date_end: null,
    date_precision: "exact",
    date_text: null,
    detention_days: null,
    conflict_group: null,
    review_status: "ai_extracted",
    review_flags: [],
    ...extra,
  };
}

const CONFLICT = "00000000-0000-4000-8000-00000000c0f1";
const ORDER = "00000000-0000-4000-8000-0000000e0005";

export const devEvents: CaseEvent[] = [
  event("1", {
    event_type: "arrest",
    title: "القبض على المتهم في كمين طريق النصر",
    description: "استوقفت القوة سيارة المتهم للاشتباه وأُلقي القبض عليه.",
    date_start: "2026-03-12",
    date_text: "١٢ / ٣ / ٢٠٢٦ الساعة ١١ مساءً",
    review_status: "confirmed",
    conflict_group: CONFLICT,
  }),
  event("2", {
    event_type: "arrest",
    title: "القبض على المتهم (رواية المتهم)",
    description: "قرر المتهم في التحقيقات أنه قُبض عليه من منزله قبل يوم من التاريخ المثبت بالمحضر.",
    date_start: "2026-03-11",
    date_text: "يوم الأربعاء اللي قبلها",
    review_status: "needs_review",
    review_flags: ["conflicting_date"],
    conflict_group: CONFLICT,
  }),
  event("3", {
    event_type: "search",
    title: "تفتيش السيارة وضبط اللفافة",
    date_start: "2026-03-12",
    description: "عُثر على لفافة بدرج السيارة ومبلغ ٤٥٠ جنيهًا.",
  }),
  event("4", {
    event_type: "prosecution_interrogation",
    title: "استجواب المتهم أمام النيابة",
    date_start: "2026-03-13",
    review_flags: ["low_ocr_quality"],
    review_status: "needs_review",
  }),
  event("5", {
    event_type: "detention_order",
    title: "أمر بالحبس الاحتياطي أربعة أيام",
    date_start: "2026-03-13",
    detention_days: 4,
  }),
  event("6", {
    event_type: "detention_renewal",
    title: "تجديد الحبس ١٥ يومًا",
    date_start: "2026-03-17",
    detention_days: 15,
    parent_event_id: ORDER,
  }),
  event("7", {
    event_type: "detention_renewal",
    title: "تجديد الحبس ١٥ يومًا أخرى",
    date_start: "2026-04-01",
    detention_days: 15,
    parent_event_id: ORDER,
    review_flags: ["handwritten_source"],
  }),
  event("8", {
    event_type: "forensic_report",
    title: "ورود تقرير المعمل الكيماوي",
    date_start: "2026-03-01",
    date_precision: "month",
    date_text: "مارس ٢٠٢٦",
  }),
  event("9", {
    event_type: "referral",
    title: "إحالة الدعوى إلى محكمة الجنح",
    date_start: "2026-04-20",
    date_precision: "approximate",
    date_text: "في أواخر أبريل تقريبًا",
  }),
  event("10", {
    event_type: "police_report",
    title: "تحرير محضر تحريات سابق عن المتهم",
    review_flags: ["ambiguous_date", "no_citation"],
    review_status: "needs_review",
    date_precision: "unknown",
    date_text: "في تاريخ سابق",
  }),
  event("11", {
    event_type: "other",
    title: "حدث مستخرج خطأً (مرفوض)",
    date_start: "2026-03-14",
    review_status: "rejected",
  }),
];

const E = (n: number) => devEvents[n - 1].id;
export const devTimelineCitations: Citation[] = [
  cite({ event: E(1) }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 1, "إنه في يوم ١٢ / ٣ / ٢٠٢٦ الساعة ١١ مساءً"),
  cite({ event: E(2) }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 2, "قبضوا عليا من البيت يوم الأربعاء"),
  cite({ event: E(3) }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 1, "وبتفتيش السيارة عثرنا على لفافة"),
  cite({ event: E(4) }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 1, "وبسؤال المتهم شفاهة"),
  cite({ event: E(5) }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 3, "أمرنا بحبس المتهم أربعة أيام احتياطيًا"),
  cite({ event: E(6) }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 3, "قررنا تجديد حبس المتهم خمسة عشر يومًا"),
  cite({ event: E(7) }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 3, "تجديد حبس المتهم خمسة عشر يومًا أخرى"),
  cite({ event: E(8) }, DOC_LAB, "تقرير المعمل الكيماوي.pdf", 1, "ورد إلينا في شهر مارس"),
  cite({ event: E(9) }, DOC_PROSEC, "تحقيقات النيابة العامة.pdf", 3, "تُحال الأوراق إلى محكمة الجنح"),
  cite({ event: E(11) }, DOC_POLICE, "محضر الضبط والتفتيش.pdf", 2, "—"),
];

export const DEV_SAMPLE_DOC = DOC_POLICE;
export const DEV_SAMPLE_PDF_URL = "/node_modules/.dev-sample/sample.pdf";

// ---- W3: notes, legal sources, analysis, Q&A, history -----------------------------------
// Legal texts below are sample wording for the preview only, not quotations of the law.

export const devSummaryVersions: CaseSummary[] = [
  { id: SUMMARY_ID, run_id: RUN_SUMMARY, version: 1, overview: devSummary.overview, edited_overview: null, created_at: ago(60 * 24 * 2) },
];

function note(n: string, body: string, extra: Partial<CaseNote> = {}): CaseNote {
  return {
    id: `00000000-0000-4000-8000-00000000a0${n.padStart(2, "0")}`,
    case_id: DEV_CASE_ID,
    document_id: null,
    event_id: null,
    body,
    created_at: ago(60 * 24),
    updated_at: ago(60 * 24),
    ...extra,
  };
}

export const devNotes: CaseNote[] = [
  note("1", "محضر الضبط لم يذكر إذن النيابة بالتفتيش. نتحقق هل صدر إذن قبل الكمين، ونطلب صورة رسمية منه قبل الجلسة.", {
    document_id: DOC_POLICE,
    created_at: ago(60 * 5),
    updated_at: ago(60 * 2),
  }),
  note("2", "أسئلة لشاهد الإثبات الثاني:\n- أين كان يقف وقت التفتيش؟\n- من فتح باب السيارة؟\n- متى حُرر المحضر بالضبط؟", {
    created_at: ago(60 * 24),
    updated_at: ago(60 * 24),
  }),
  note(
    "3",
    "تقرير المعمل يذكر الوزن القائم فقط (٣٫٢ جرام) ولا يذكر الوزن الصافي ولا طريقة التحريز. نراجع سلسلة الحيازة من لحظة الضبط حتى وصول العينة إلى المعمل: من تسلّمها، ومتى، وهل الأختام سليمة؟ إن لم يوجد محضر تحريز مفصل فهذه نقطة يجب إثارتها. كذلك نراجع هل التحليل شمل كامل الكمية أم عينة منها فقط، وما نسبة المادة الفعالة إن وُجدت.",
    { document_id: DOC_LAB, created_at: ago(60 * 26), updated_at: ago(60 * 26) },
  ),
];

const LEGAL_FILE: LegalSourceFile = {
  id: "00000000-0000-4000-8000-0000000f1e01",
  title: "قانون مكافحة المخدرات وتنظيم استعمالها والاتجار فيها",
  file_name: "law-182-1960.pdf",
  source_type: "legislation",
  law_number: "182",
  law_year: 1960,
  version_label: "شامل التعديلات حتى ٢٠٢٤",
  status: "in_force",
  effective_from: null,
  effective_to: null,
  status_note: "نسخة مجمعة من المكتبة. راجع الجريدة الرسمية عند الشك.",
};

function legal(n: string, extra: Partial<LegalSource> & Pick<LegalSource, "source_type" | "title" | "content">): LegalSource {
  return {
    id: `00000000-0000-4000-8000-00000000150${n}`,
    file_id: LEGAL_FILE.id,
    law_number: null,
    law_year: null,
    article_number: null,
    ruling_number: null,
    judicial_year: null,
    ruling_date: null,
    court: null,
    heading: null,
    principle_text: null,
    status: "in_force",
    effective_from: null,
    effective_to: null,
    source_page: null,
    ...extra,
  };
}

export const devLegalSources: LegalSource[] = [
  legal("1", {
    source_type: "legislation",
    title: "قانون مكافحة المخدرات رقم ١٨٢ لسنة ١٩٦٠",
    law_number: "182",
    law_year: 1960,
    article_number: "37",
    heading: "عقوبة الحيازة بقصد التعاطي",
    content:
      "(نص تجريبي للعرض) يعاقب كل من حاز أو أحرز جوهرًا مخدرًا بقصد التعاطي أو الاستعمال الشخصي في غير الأحوال المصرح بها قانونًا، ويجوز للمحكمة بدلًا من العقوبة أن تأمر بإيداع المتهم إحدى المصحات.",
    source_page: 14,
  }),
  legal("2", {
    source_type: "legislation",
    title: "قانون الإجراءات الجنائية رقم ١٥٠ لسنة ١٩٥٠",
    law_number: "150",
    law_year: 1950,
    article_number: "41",
    content:
      "(نص تجريبي للعرض) لا يجوز لأحد من رجال السلطة الدخول في أي محل مسكون إلا في الأحوال المبينة في القانون، ولا يجوز تفتيش الأشخاص أو الأماكن إلا بإذن مسبب من سلطة التحقيق أو في حالة التلبس.",
    source_page: 9,
  }),
  legal("3", {
    source_type: "case_law",
    title: "حكم محكمة النقض – الدائرة الجنائية",
    ruling_number: "12345",
    judicial_year: "88",
    ruling_date: "2019-05-12",
    court: "محكمة النقض – الدائرة الجنائية",
    principle_text: "(مبدأ تجريبي) التفتيش الذي يجري بغير إذن من سلطة التحقيق وفي غير حالة تلبس يقع باطلًا، ويبطل الدليل المستمد منه.",
    content:
      "(نص تجريبي للعرض) لما كان ذلك، وكان الثابت من الأوراق أن الضابط قام بتفتيش سيارة الطاعن دون أن يكون بيده إذن من النيابة العامة، ودون أن تتوافر في حقه حالة من حالات التلبس، فإن التفتيش يكون قد وقع باطلًا…",
    source_page: 3,
  }),
  legal("4", {
    source_type: "legislation",
    title: "قانون الإجراءات الجنائية الجديد رقم ١٧٤ لسنة ٢٠٢٥",
    law_number: "174",
    law_year: 2025,
    article_number: "47",
    status: "not_yet_in_force",
    effective_from: "2027-10-01",
    content: "(نص تجريبي للعرض) يجب أن يكون إذن التفتيش مكتوبًا ومسببًا ومحدد المدة، وأن يُثبت في المحضر رقم الإذن وتاريخه والجهة التي أصدرته.",
    source_page: 21,
  }),
  legal("5", {
    source_type: "doctrine",
    title: "محاضرات في شرح قانون الإجراءات الجنائية (نموذج)",
    heading: "ضمانات التفتيش",
    content: "(نص تجريبي للعرض) يذهب الفقه إلى أن ضمانات التفتيش ليست مجرد شكليات، بل هي حماية لحرمة الحياة الخاصة، ولذلك يُفسَّر الاستثناء تفسيرًا ضيقًا.",
    source_page: 112,
  }),
];

const L = devLegalSources;

export const devLegalSourceCards: LegalSource[] = devLegalSources.map((s) => ({
  ...s,
  legal_source_files: { ...LEGAL_FILE, title: s.title, law_number: s.law_number, law_year: s.law_year },
}));

function candidate(n: number, src: LegalSource, bucket: LegalCandidate["bucket"], score: number, accepted: boolean | null): LegalCandidate {
  return {
    id: `00000000-0000-4000-8000-0000000ca0${String(n).padStart(2, "0")}`,
    run_id: RUN_RETRIEVAL,
    legal_source_id: src.id,
    bucket,
    rank: n,
    score,
    accepted,
    decided_at: accepted == null ? null : ago(60 * 22),
    legal_sources: src,
  };
}

export const devCandidates: LegalCandidate[] = [
  candidate(1, L[0], "main", 0.86, true),
  candidate(2, L[1], "main", 0.81, null),
  candidate(3, L[2], "main", 0.78, false),
  candidate(4, L[3], "not_yet_in_force", 0.7, null),
  candidate(5, L[4], "doctrine", 0.62, null),
];

export const devAccepted = devCandidates
  .filter((c) => c.accepted === true)
  .map((c) => ({ legal_source_id: c.legal_source_id, decided_at: c.decided_at, legal_sources: c.legal_sources }));

let w3Seq = 500;
function citeTo(
  owner: { item?: string; message?: string; run: string },
  target: { doc?: [string, string, number]; legal?: string; note?: string },
  excerpt: string | null = null,
): Citation {
  w3Seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(w3Seq).padStart(12, "0")}`,
    run_id: owner.run,
    kind: target.doc ? "document" : target.legal ? "legal_source" : "note",
    event_id: null,
    summary_claim_id: null,
    analysis_item_id: owner.item ?? null,
    chat_message_id: owner.message ?? null,
    document_id: target.doc?.[0] ?? null,
    file_name: target.doc?.[1] ?? null,
    page_number: target.doc?.[2] ?? null,
    legal_source_id: target.legal ?? null,
    note_id: target.note ?? null,
    quoted_excerpt: excerpt,
  };
}

const POLICE: [string, string] = [DOC_POLICE, "محضر الضبط والتفتيش.pdf"];
const PROSEC: [string, string] = [DOC_PROSEC, "تحقيقات النيابة العامة.pdf"];
const LAB: [string, string] = [DOC_LAB, "تقرير المعمل الكيماوي.pdf"];

let itemSeq = 0;
function item(section: AnalysisItem["section"], text: string, basis: AnalysisItem["basis"], flags: AnalysisItem["review_flags"] = []): AnalysisItem {
  itemSeq += 1;
  return {
    id: `00000000-0000-4000-8000-0000000a1${String(itemSeq).padStart(3, "0")}`,
    run_id: RUN_ANALYSIS,
    section,
    ordinal: itemSeq,
    text,
    basis,
    review_status: flags.length ? "needs_review" : "ai_extracted",
    review_flags: flags,
  };
}

export const devAnalysisItems: AnalysisItem[] = [
  item("facts_summary", "ضُبط المتهم في ١٢ مارس ٢٠٢٦ بكمين طريق النصر، وعُثر بسيارته على لفافة بها مادة يُشتبه في أنها مخدرة.", "explicit"),
  item("facts_summary", "أنكر المتهم في تحقيقات النيابة صلته بالمضبوطات، وقرر أن السيارة مملوكة لشقيقه.", "explicit"),
  item("parties", "المتهم (س. م. ع.)، والنقيب (ح. ر.) محرر المحضر، وأمين الشرطة (ك. ف.) شاهد إثبات.", "explicit"),
  item("charges", "حيازة جوهر مخدر بقصد التعاطي، والمادة المرشحة هي المادة ٣٧ من القانون ١٨٢ لسنة ١٩٦٠.", "explicit"),
  item("contradictions", "يذكر محضر الضبط أن القبض تم في الكمين الساعة ١١ مساءً، بينما قرر المتهم أنه قُبض عليه من منزله يوم الأربعاء.", "explicit"),
  item("contradictions", "قرر الضابط أن المتهم حاول الفرار، ولم يرد ذلك في أقوال شاهد الإثبات الثاني.", "inference"),
  item("defense_points", "الدفع ببطلان التفتيش لعدم وجود إذن من النيابة في الأوراق وعدم توافر حالة تلبس ظاهرة.", "inference"),
  item("defense_points", "الدفع بالتشكيك في مكان القبض وزمانه استنادًا إلى التناقض بين المحضر وأقوال المتهم.", "inference"),
  item("defense_points", "التشكيك في سلامة سلسلة الحيازة للعينة المرسلة إلى المعمل.", "inference", ["no_citation"]),
  item("missing_evidence", "صورة إذن النيابة بالتفتيش إن وُجد، وبيان رقمه وتاريخه.", "inference"),
  item("missing_evidence", "محضر التحريز وبيان الأختام والوزن الصافي للمضبوطات.", "explicit"),
  item("follow_up_questions", "هل توجد كاميرات مراقبة في موقع الكمين أو قرب منزل المتهم؟", "inference"),
];

const A = devAnalysisItems;
export const devAnalysisCitations: Citation[] = [
  citeTo({ item: A[0].id, run: RUN_ANALYSIS }, { doc: [...POLICE, 1] }, "وبتفتيش السيارة عثرنا على لفافة"),
  citeTo({ item: A[1].id, run: RUN_ANALYSIS }, { doc: [...PROSEC, 2] }, "السيارة دي بتاعة أخويا"),
  citeTo({ item: A[2].id, run: RUN_ANALYSIS }, { doc: [...POLICE, 1] }, "أنا النقيب ح. ر. رئيس قوة الكمين"),
  citeTo({ item: A[3].id, run: RUN_ANALYSIS }, { doc: [...PROSEC, 3] }),
  citeTo({ item: A[3].id, run: RUN_ANALYSIS }, { legal: L[0].id }),
  citeTo({ item: A[4].id, run: RUN_ANALYSIS }, { doc: [...POLICE, 1] }, "إنه في يوم ١٢ / ٣ / ٢٠٢٦ الساعة ١١ مساءً"),
  citeTo({ item: A[4].id, run: RUN_ANALYSIS }, { doc: [...PROSEC, 2] }, "قبضوا عليا من البيت يوم الأربعاء"),
  citeTo({ item: A[5].id, run: RUN_ANALYSIS }, { doc: [...POLICE, 2] }),
  citeTo({ item: A[6].id, run: RUN_ANALYSIS }, { doc: [...POLICE, 1] }),
  citeTo({ item: A[6].id, run: RUN_ANALYSIS }, { legal: L[0].id }),
  citeTo({ item: A[6].id, run: RUN_ANALYSIS }, { note: devNotes[0].id }),
  citeTo({ item: A[7].id, run: RUN_ANALYSIS }, { doc: [...PROSEC, 2] }),
  citeTo({ item: A[9].id, run: RUN_ANALYSIS }, { note: devNotes[0].id }),
  citeTo({ item: A[10].id, run: RUN_ANALYSIS }, { doc: [...LAB, 2] }, "الوزن القائم ٣٫٢ جرام"),
  citeTo({ item: A[11].id, run: RUN_ANALYSIS }, { doc: [...POLICE, 1] }),
];

function message(id: string, run: string, role: ChatMessage["role"], content: string, minutesAgo: number, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id, run_id: run, role, content, not_found: false, review_flags: [], created_at: ago(minutesAgo), ...extra };
}

export const devMessages: ChatMessage[] = [
  message("00000000-0000-4000-8000-0000000c5a01", RUN_ASK1, "user", "متى وأين قُبض على المتهم؟", 60 * 3),
  message(
    "00000000-0000-4000-8000-0000000c5a02",
    RUN_ASK1,
    "assistant",
    "وفق محضر الضبط، قُبض على المتهم يوم ١٢ مارس ٢٠٢٦ نحو الساعة ١١ مساءً في كمين طريق النصر. لكن المتهم قرر في تحقيقات النيابة أنه قُبض عليه من منزله يوم الأربعاء، وهو تناقض في مكان القبض وزمانه.",
    60 * 3 - 1,
  ),
  message("00000000-0000-4000-8000-0000000c5a03", RUN_ASK2, "user", "هل يذكر المحضر اسم وكيل النيابة الذي أصدر إذن التفتيش؟", 60 * 2),
  message("00000000-0000-4000-8000-0000000c5a04", RUN_ASK2, "assistant", "لم يُعثر على إجابة في الملفات المختارة.", 60 * 2 - 1, {
    not_found: true,
  }),
  message("00000000-0000-4000-8000-0000000c5a05", RUN_ASK3, "user", "ما الوزن الصافي للمضبوطات؟", 30),
  message("00000000-0000-4000-8000-0000000c5a06", RUN_ASK4, "user", "هل وقّع المتهم على محضر الضبط؟", 1),
];

export const devAnswerCitations: Citation[] = [
  citeTo({ message: devMessages[1].id, run: RUN_ASK1 }, { doc: [...POLICE, 1] }, "إنه في يوم ١٢ / ٣ / ٢٠٢٦ الساعة ١١ مساءً"),
  citeTo({ message: devMessages[1].id, run: RUN_ASK1 }, { doc: [...PROSEC, 2] }, "قبضوا عليا من البيت يوم الأربعاء"),
];

const ref = (d: [string, string]): RunDocumentRef => ({ document_id: d[0], file_name: d[1] });
const ASK_FILES = [ref(POLICE), ref(PROSEC)];
export const devAskRunFiles = new Map<string, RunDocumentRef[]>([
  [RUN_ASK1, ASK_FILES],
  [RUN_ASK2, ASK_FILES],
  [RUN_ASK3, [ref(LAB)]],
  [RUN_ASK4, ASK_FILES],
]);

/** Inputs each run was frozen with (run_documents / run_notes / run_legal_sources). */
export const devRunInputs: Record<string, { docs: string[]; notes: string[]; legal: string[] }> = {
  [RUN_ANALYSIS]: { docs: [DOC_POLICE, DOC_PROSEC, DOC_LAB], notes: [devNotes[0].id], legal: [L[0].id] },
  [RUN_RETRIEVAL]: { docs: [], notes: [], legal: [] },
  [RUN_ASK4]: { docs: [DOC_POLICE, DOC_PROSEC], notes: [], legal: [] },
};

export const devHistory: RunHistoryRow[] = devRuns.map((r) => {
  const docs =
    r.task_type === "ask"
      ? (devAskRunFiles.get(r.id) ?? [])
      : r.task_type === "retrieval"
        ? []
        : [ref(POLICE), ref(PROSEC), ref(LAB)];
  return {
    run_id: r.id,
    task_type: r.task_type,
    status: r.status,
    attempt: r.attempt,
    params:
      r.task_type === "ask"
        ? { question: devMessages.find((m) => m.run_id === r.id && m.role === "user")?.content ?? "" }
        : r.params,
    model_id: r.status === "succeeded" ? "claude-sonnet-5-5" : null,
    prompt_version: r.status === "succeeded" ? `${r.task_type}-v1.0` : null,
    created_at: r.created_at,
    started_at: r.started_at,
    finished_at: r.finished_at,
    duration_ms: r.duration_ms,
    error_code: r.error_code,
    error_message: r.error_message,
    documents: docs,
    note_count: r.id === RUN_ANALYSIS ? 1 : 0,
    legal_source_count: r.id === RUN_ANALYSIS ? 1 : 0,
  };
});

export const DEV_RUNS = { RUN_RETRIEVAL, RUN_ANALYSIS };
