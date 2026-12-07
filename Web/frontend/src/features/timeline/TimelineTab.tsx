import { History } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { CaseEvent, ReviewStatus, RunRow } from "@/lib/types";
import { useRunCitations } from "@/features/review/citations";
import { timelineText } from "@/features/review/copyText";
import { CopyWithReferences } from "@/features/review/CopyWithReferences";
import { TaskEmptyState, TaskHeader } from "@/features/runs/TaskHeader";
import { useTaskRuns } from "@/features/runs/useCaseRuns";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { TimelineView } from "./TimelineView";
import { useSetEventStatus, useTimelineEvents } from "./useTimeline";

/** S-07 Timeline tab (UF-06). */
export function TimelineTab() {
  const { t } = useTranslation();
  const { caseRow } = useWorkspace();
  const caseId = caseRow.id;
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [params] = useSearchParams();
  // History opens a specific result with ?run=.
  const [pickedRunId, setPickedRunId] = useState<string | null>(params.get("run"));

  const { succeeded, isLoading: runsLoading } = useTaskRuns(caseId, "timeline");
  const current = succeeded.find((r) => r.id === pickedRunId) ?? succeeded[0];

  const events = useTimelineEvents(caseId, current?.id);
  const citations = useRunCitations(caseId, "timeline", current?.id);
  const setStatus = useSetEventStatus(caseId, current?.id);

  function onSetStatus(event: CaseEvent, status: ReviewStatus) {
    const restoring = event.review_status === "rejected";
    setStatus.mutate(
      { id: event.id, review_status: status },
      {
        onSuccess: () => {
          if (status === "confirmed") toast.success(t("timeline.confirmedToast"));
          else if (status === "rejected") toast.success(t("timeline.rejectedToast"));
          else if (restoring) toast.success(t("timeline.restoredToast"));
        },
        onError: (err) => toast.error(errorText(t, err)),
      },
    );
  }

  return (
    <div className="space-y-5">
      <TaskHeader
        caseRow={caseRow}
        task="timeline"
        hasResult={!!current}
        checklistOpen={checklistOpen}
        onChecklistOpenChange={setChecklistOpen}
      >
        {succeeded.length > 1 && current && (
          <RunPicker runs={succeeded} value={current.id} onChange={setPickedRunId} />
        )}
        {current && (
          <CopyWithReferences
            disabled={events.isLoading || citations.isLoading}
            build={() => timelineText(t, caseRow.title, events.data ?? [], citations.byOwner)}
          />
        )}
      </TaskHeader>

      {runsLoading ? (
        <TimelineSkeleton />
      ) : !current ? (
        <TaskEmptyState caseRow={caseRow} task="timeline" onStart={() => setChecklistOpen(true)} />
      ) : events.isLoading || citations.isLoading ? (
        <TimelineSkeleton />
      ) : (
        <TimelineView
          key={current.id}
          events={events.data ?? []}
          citations={citations.byOwner}
          readOnly={caseRow.status === "archived"}
          onSetStatus={onSetStatus}
        />
      )}
    </div>
  );
}

function RunPicker({ runs, value, onChange }: { runs: RunRow[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="min-w-56 bg-card" aria-label={t("timeline.runs")}>
        <History className="size-4 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {runs.map((r, i) => (
          <SelectItem key={r.id} value={r.id}>
            {t("timeline.runLabel", { date: formatDateTime(r.finished_at ?? r.created_at) })}
            {i === 0 && <span className="ms-1 text-xs text-muted-foreground">({t("summary.latest")})</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TimelineSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-14 rounded-2xl" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid grid-cols-[8.5rem_2.25rem_1fr] gap-3">
          <Skeleton className="h-5" />
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ))}
    </div>
  );
}
