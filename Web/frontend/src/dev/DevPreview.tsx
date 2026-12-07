// Development-only screen (/__dev/preview): renders the case screens with fixture data so
// they can be checked without signing in. Writes fail (no session) and roll back.
// Excluded from production builds (see App.tsx).
import { useTranslation } from "react-i18next";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { BrandMark } from "@/components/BrandMark";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import type { CaseEvent, ReviewStatus, SummaryClaim } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AnalysisPanel } from "@/features/analysis/AnalysisTab";
import { AskPanel } from "@/features/ask/AskTab";
import { messagesKey } from "@/features/ask/useAsk";
import { documentsKey } from "@/features/files/useCaseDocuments";
import { HistoryPanel } from "@/features/history/HistoryTab";
import { LegalSourceCard } from "@/features/legal/LegalSourceCard";
import { LegalPanel } from "@/features/legal/LegalTab";
import { acceptedKey, candidatesKey } from "@/features/legal/useLegal";
import { NotesPanel } from "@/features/notes/NotesTab";
import { notesKey } from "@/features/notes/useNotes";
import { groupCitations } from "@/features/review/citations";
import { ChecklistDialogView, isSelectable } from "@/features/runs/FileChecklist";
import { RunStatusCard } from "@/features/runs/RunStatusCard";
import { TaskEmptyState, TaskHeader } from "@/features/runs/TaskHeader";
import { resultsKey, runsKey } from "@/features/runs/useCaseRuns";
import { SummaryView } from "@/features/summary/SummaryView";
import { summaryText, timelineText } from "@/features/review/copyText";
import { CopyWithReferences } from "@/features/review/CopyWithReferences";
import { TimelineView } from "@/features/timeline/TimelineView";
import { SourceViewer } from "@/features/viewer/SourceViewer";
import {
  DEV_CASE_ID,
  DEV_RUNS,
  DEV_SAMPLE_PDF_URL,
  devAccepted,
  devAnalysisCitations,
  devAnalysisItems,
  devAnswerCitations,
  devAskRunFiles,
  devCandidates,
  devCase,
  devDocuments,
  devEvents,
  devHistory,
  devLegalSourceCards,
  devLegalSources,
  devMessages,
  devNotes,
  devRunCards,
  devRunInputs,
  devRuns,
  devSummary,
  devSummaryCitations,
  devSummaryDocuments,
  devSummaryVersions,
  devTimelineCitations,
} from "./fixtures";

const SECTIONS = [
  "summary",
  "timeline",
  "legal",
  "analysis",
  "ask",
  "notes",
  "history",
  "checklist",
  "runs",
  "empty",
] as const;
type Section = (typeof SECTIONS)[number];

function seed(qc: QueryClient) {
  for (const prefix of [
    "runs",
    "case-documents",
    "run-history-docs",
    "source-file",
    "citation",
    "document-page",
    "results",
    "notes",
    "legal-source",
    "legal-sources",
    "run-history",
    "run-history-row",
    "run_documents",
    "run_notes",
    "run_legal_sources",
  ]) {
    qc.setQueryDefaults([prefix], { staleTime: Infinity, refetchInterval: false, retry: false });
  }
  const id = DEV_CASE_ID;
  qc.setQueryData(runsKey(id), devRuns);
  qc.setQueryData(documentsKey(id), devDocuments);
  qc.setQueryData(notesKey(id), devNotes);
  qc.setQueryData([...resultsKey(id, "summary"), "versions"], devSummaryVersions);
  // Legal
  qc.setQueryData(candidatesKey(id, DEV_RUNS.RUN_RETRIEVAL), devCandidates);
  qc.setQueryData(acceptedKey(id), devAccepted);
  for (const s of devLegalSourceCards) qc.setQueryData(["legal-source", s.id], s);
  // Analysis
  const A = DEV_RUNS.RUN_ANALYSIS;
  qc.setQueryData([...resultsKey(id, "analysis"), "items", A], devAnalysisItems);
  qc.setQueryData([...resultsKey(id, "analysis"), "citations", A], devAnalysisCitations);
  qc.setQueryData(["run-history-row", A], devHistory.find((h) => h.run_id === A));
  for (const [runId, inputs] of Object.entries(devRunInputs)) {
    qc.setQueryData(["run_documents", runId], inputs.docs);
    qc.setQueryData(["run_notes", runId], inputs.notes);
    qc.setQueryData(["run_legal_sources", runId], inputs.legal);
  }
  const legalIds = devRunInputs[A].legal;
  qc.setQueryData(["legal-sources", legalIds.slice().sort().join(",")], devLegalSources.filter((s) => legalIds.includes(s.id)));
  // Q&A
  qc.setQueryData(messagesKey(id), devMessages);
  const answers = devMessages.filter((m) => m.role === "assistant").map((m) => m.id);
  qc.setQueryData([...resultsKey(id, "ask"), "citations", answers.join(",")], devAnswerCitations);
  const askRuns = devMessages.filter((m) => m.role === "user").map((m) => m.run_id!);
  qc.setQueryData([...resultsKey(id, "ask"), "files", askRuns.join(",")], devAskRunFiles);
  // History
  qc.setQueryData(["run-history", id], devHistory);
  for (const c of [...devSummaryCitations, ...devTimelineCitations]) qc.setQueryData(["citation", c.id], c);
  for (const d of devDocuments) {
    for (let page = 1; page <= 3; page++) {
      const quality = page === 2 && d.status === "needs_review" ? "low_confidence" : page === 2 ? "handwritten" : "ok";
      qc.setQueryData(["document-page", d.id, page], {
        page_number: page,
        quality,
        ocr_confidence: quality === "ok" ? 0.97 : 0.61,
        text: "نص تجريبي مستخرج من الصفحة لأغراض العرض فقط.\nإنه في يوم ١٢ / ٣ / ٢٠٢٦ الساعة ١١ مساءً، وأثناء تواجدنا بكمين طريق النصر…",
      });
    }
  }
}

export default function DevPreview() {
  const qc = useQueryClient();
  const [ready] = useState(() => {
    seed(qc);
    return true;
  });
  const [params, setParams] = useSearchParams();
  const section = (params.get("section") as Section) ?? "summary";
  const [sampleReady, setSampleReady] = useState(false);

  // The sample PDF stands in for every file's original.
  useEffect(() => {
    void fetch(DEV_SAMPLE_PDF_URL)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        for (const d of devDocuments) qc.setQueryData(["source-file", d.id], blob);
        setSampleReady(true);
      })
      .catch(() => console.warn("[dev] sample PDF missing at", DEV_SAMPLE_PDF_URL));
  }, [qc]);

  if (!ready) return null;

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <BrandMark />
          <span className="rounded bg-status-review/20 px-2 py-0.5 text-xs font-semibold">DEV PREVIEW</span>
          <nav className="flex flex-wrap gap-1">
            {SECTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setParams({ section: s })}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm",
                  s === section ? "bg-primary text-primary-foreground" : "hover:bg-secondary",
                )}
              >
                {s}
              </button>
            ))}
          </nav>
          <LanguageSwitch className="ms-auto" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {section === "summary" && <SummarySection />}
        {section === "timeline" && <TimelineSection />}
        {section === "checklist" && <ChecklistSection />}
        {section === "legal" && <LegalPanel caseRow={devCase} />}
        {section === "analysis" && <AnalysisPanel caseRow={devCase} />}
        {section === "ask" && <AskPanel caseRow={devCase} />}
        {section === "notes" && <NotesPanel caseRow={devCase} />}
        {section === "history" && <HistoryPanel caseRow={devCase} />}
        {section === "runs" && (
          <div className="space-y-4">
            {devRunCards.map((r) => (
              <RunStatusCard key={r.id} run={r} />
            ))}
          </div>
        )}
        {section === "empty" && (
          <div className="space-y-6">
            <TaskEmptyState caseRow={devCase} task="summary" onStart={() => undefined} />
            <TaskEmptyState caseRow={devCase} task="timeline" onStart={() => undefined} />
            <TaskEmptyState caseRow={devCase} task="retrieval" onStart={() => undefined} />
            <TaskEmptyState caseRow={devCase} task="analysis" onStart={() => undefined} />
          </div>
        )}
      </main>
      {sampleReady && <SourceViewer caseId={DEV_CASE_ID} />}
      <LegalSourceCard />
    </div>
  );
}

function SummarySection() {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<string | null>(null);
  const [claims, setClaims] = useState<SummaryClaim[]>(devSummary.claims);
  const [open, setOpen] = useState(false);
  return (
    <>
      <TaskHeader caseRow={devCase} task="summary" hasResult checklistOpen={open} onChecklistOpenChange={setOpen}>
        <CopyWithReferences
          build={() =>
            summaryText(t, devCase.title, overview ?? devSummary.overview, claims, groupCitations(devSummaryCitations))
          }
        />
      </TaskHeader>
      <SummaryView
        overview={devSummary.overview}
        editedOverview={overview}
        claims={claims}
        citations={groupCitations(devSummaryCitations)}
        documents={devSummaryDocuments}
        readOnly={false}
        onSaveOverview={async (text) => setOverview(text)}
        onSaveClaim={async (id, text) => setClaims((cs) => cs.map((c) => (c.id === id ? { ...c, edited_text: text } : c)))}
      />
    </>
  );
}

function TimelineSection() {
  const { t } = useTranslation();
  const [events, setEvents] = useState<CaseEvent[]>(devEvents);
  const [open, setOpen] = useState(false);
  return (
    <>
      <TaskHeader caseRow={devCase} task="timeline" hasResult checklistOpen={open} onChecklistOpenChange={setOpen}>
        <CopyWithReferences build={() => timelineText(t, devCase.title, events, groupCitations(devTimelineCitations))} />
      </TaskHeader>
      <TimelineView
        events={events}
        citations={groupCitations(devTimelineCitations)}
        readOnly={false}
        onSetStatus={(e, status: ReviewStatus) =>
          setEvents((list) => list.map((x) => (x.id === e.id ? { ...x, review_status: status } : x)))
        }
      />
    </>
  );
}

function ChecklistSection() {
  const lastRunAt = devRuns.find((r) => r.task_type === "timeline")!.created_at;
  const newIds = new Set(devDocuments.filter((d) => d.uploaded_at > lastRunAt).map((d) => d.id));
  const [selected, setSelected] = useState(
    () => new Set(devDocuments.filter((d) => isSelectable(d) && !newIds.has(d.id)).map((d) => d.id)),
  );
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" className="rounded-md border px-3 py-1.5" onClick={() => setOpen(true)}>
        open checklist
      </button>
      <ChecklistDialogView
        task="timeline"
        open={open}
        onOpenChange={setOpen}
        caseId={DEV_CASE_ID}
        docs={devDocuments}
        loading={false}
        selected={selected}
        onSelectedChange={setSelected}
        newIds={newIds}
        prefilled
        busy={false}
        onStart={() => setOpen(false)}
      />
    </>
  );
}
