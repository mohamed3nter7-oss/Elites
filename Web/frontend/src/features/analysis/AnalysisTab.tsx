import { History, RefreshCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import type { CaseRow, RunRow } from "@/lib/types";
import { useRunCitations } from "@/features/review/citations";
import { analysisText } from "@/features/review/copyText";
import { CopyWithReferences } from "@/features/review/CopyWithReferences";
import { useRunInputIds } from "@/features/runs/FileChecklist";
import { TaskEmptyState, TaskHeader, useStartBlocked } from "@/features/runs/TaskHeader";
import { useTaskRuns } from "@/features/runs/useCaseRuns";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { AnalysisSetupDialog } from "./AnalysisSetupDialog";
import { AnalysisView } from "./AnalysisView";
import { useAnalysisItems, useLegalSourcesByIds, useRunHistoryRow } from "./useAnalysis";

/** S-11 Analysis tab (UF-09). */
export function AnalysisTab() {
  const { caseRow } = useWorkspace();
  return <AnalysisPanel caseRow={caseRow} />;
}

export function AnalysisPanel({ caseRow }: { caseRow: CaseRow }) {
  const { t } = useTranslation();
  const caseId = caseRow.id;
  const [params, setParams] = useSearchParams();
  const [setupOpen, setSetupOpen] = useState(false);
  const [rerunFrom, setRerunFrom] = useState<string | null>(null);
  const [pickedRunId, setPickedRunId] = useState<string | null>(params.get("run"));
  const blocked = useStartBlocked(caseRow, "analysis");

  const { succeeded, isLoading: runsLoading } = useTaskRuns(caseId, "analysis");
  const current = succeeded.find((r) => r.id === pickedRunId) ?? succeeded[0];
  const items = useAnalysisItems(caseId, current?.id);
  const citations = useRunCitations(caseId, "analysis", current?.id);
  const history = useRunHistoryRow(current?.id);
  const legalIds = useRunInputIds("run_legal_sources", current?.id);
  const legal = useLegalSourcesByIds(legalIds.data);

  // "Use in an analysis" from the Legal tab lands here with ?setup=1.
  useEffect(() => {
    if (params.get("setup") !== "1") return;
    if (!blocked) {
      setRerunFrom(null);
      setSetupOpen(true);
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("setup");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [params, setParams, blocked]);

  function openSetup(fromRunId: string | null) {
    setRerunFrom(fromRunId);
    setSetupOpen(true);
  }

  return (
    <div className="space-y-5">
      <TaskHeader
        caseRow={caseRow}
        task="analysis"
        hasResult={!!current}
        checklistOpen={setupOpen && !rerunFrom}
        onChecklistOpenChange={(o) => (o ? openSetup(null) : setSetupOpen(false))}
        customStart
      >
        {succeeded.length > 1 && current && (
          <AnalysisPicker runs={succeeded} value={current.id} onChange={setPickedRunId} />
        )}
        {current && (
          <CopyWithReferences
            disabled={items.isLoading || citations.isLoading}
            build={() => analysisText(t, caseRow.title, items.data ?? [], citations.byOwner, legal.data)}
          />
        )}
        {current && (
          <Button variant="outline" onClick={() => openSetup(current.id)} disabled={!!blocked} title={blocked ?? undefined}>
            <RefreshCcw className="size-4" aria-hidden />
            {t("analysis.rerun")}
          </Button>
        )}
      </TaskHeader>

      {runsLoading ? (
        <AnalysisSkeleton />
      ) : !current ? (
        <TaskEmptyState caseRow={caseRow} task="analysis" onStart={() => openSetup(null)} />
      ) : items.isLoading || citations.isLoading ? (
        <AnalysisSkeleton />
      ) : (
        <AnalysisView
          key={current.id}
          items={items.data ?? []}
          citations={citations.byOwner}
          inputs={{
            createdAt: current.created_at,
            documents: history.data?.documents,
            legal: legal.data,
            legalCount: legalIds.data?.length ?? history.data?.legal_source_count ?? 0,
            noteCount: history.data?.note_count ?? 0,
            skipLegal: current.params?.skip_legal === true,
          }}
        />
      )}

      <AnalysisSetupDialog
        caseId={caseId}
        open={setupOpen}
        onOpenChange={setSetupOpen}
        fromRunId={rerunFrom}
        onStarted={() => setPickedRunId(null)}
      />
    </div>
  );
}

function AnalysisPicker({ runs, value, onChange }: { runs: RunRow[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="min-w-52 bg-card" aria-label={t("analysis.versions")}>
        <History className="size-4 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {runs.map((r, i) => (
          <SelectItem key={r.id} value={r.id}>
            {t("analysis.versionLabel", { date: formatDateTime(r.created_at) })}
            {i === 0 && <span className="ms-1 text-xs text-muted-foreground">({t("summary.latest")})</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AnalysisSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="space-y-4">
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}
