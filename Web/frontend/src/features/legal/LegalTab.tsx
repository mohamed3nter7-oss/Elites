import { History } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { CaseRow, LegalCandidate, RunRow } from "@/lib/types";
import { TaskEmptyState, TaskHeader } from "@/features/runs/TaskHeader";
import { useTaskRuns } from "@/features/runs/useCaseRuns";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { ArticleLookup } from "./ArticleLookup";
import { LegalStartDialog } from "./LegalStartDialog";
import { LegalView } from "./LegalView";
import { useCandidates, useSetAccepted } from "./useLegal";

/** S-10 Legal tab (UF-08): retrieval, the lawyer's accept decisions, and article look-up. */
export function LegalTab() {
  const { caseRow } = useWorkspace();
  return <LegalPanel caseRow={caseRow} />;
}

export function LegalPanel({ caseRow }: { caseRow: CaseRow }) {
  const { t } = useTranslation();
  const caseId = caseRow.id;
  const [params] = useSearchParams();
  const [startOpen, setStartOpen] = useState(false);
  const [pickedRunId, setPickedRunId] = useState<string | null>(params.get("run"));

  const { succeeded, isLoading: runsLoading } = useTaskRuns(caseId, "retrieval");
  const current = succeeded.find((r) => r.id === pickedRunId) ?? succeeded[0];
  const candidates = useCandidates(caseId, current?.id);
  const setAccepted = useSetAccepted(caseId, current?.id);
  const readOnly = caseRow.status === "archived";

  function onToggle(c: LegalCandidate, accepted: boolean) {
    setAccepted.mutate({ id: c.id, accepted }, { onError: (err) => toast.error(errorText(t, err)) });
  }

  return (
    <div className="space-y-5">
      <TaskHeader
        caseRow={caseRow}
        task="retrieval"
        hasResult={!!current}
        checklistOpen={startOpen}
        onChecklistOpenChange={setStartOpen}
        customStart
      >
        {succeeded.length > 1 && current && <RetrievalPicker runs={succeeded} value={current.id} onChange={setPickedRunId} />}
      </TaskHeader>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {runsLoading ? (
            <LegalSkeleton />
          ) : !current ? (
            <TaskEmptyState caseRow={caseRow} task="retrieval" onStart={() => setStartOpen(true)} />
          ) : candidates.isLoading ? (
            <LegalSkeleton />
          ) : (
            <LegalView caseId={caseId} candidates={candidates.data ?? []} readOnly={readOnly} onToggle={onToggle} />
          )}
        </div>
        <aside className="lg:sticky lg:top-4">
          <ArticleLookup />
        </aside>
      </div>

      <LegalStartDialog caseId={caseId} open={startOpen} onOpenChange={setStartOpen} />
    </div>
  );
}

function RetrievalPicker({ runs, value, onChange }: { runs: RunRow[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="min-w-52 bg-card" aria-label={t("legal.runs")}>
        <History className="size-4 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {runs.map((r, i) => (
          <SelectItem key={r.id} value={r.id}>
            {t("legal.runLabel", { date: formatDateTime(r.created_at) })}
            {r.params?.summary_id ? <span className="ms-1 text-xs text-muted-foreground">· {t("history.fromSummary")}</span> : null}
            {i === 0 && <span className="ms-1 text-xs text-muted-foreground">({t("summary.latest")})</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function LegalSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-12 rounded-xl" />
      <Skeleton className="h-40 rounded-2xl" />
      <Skeleton className="h-40 rounded-2xl" />
    </div>
  );
}
