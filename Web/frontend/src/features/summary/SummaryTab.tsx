import { History } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/format";
import type { CaseSummary } from "@/lib/types";
import { useRunCitations } from "@/features/review/citations";
import { summaryText } from "@/features/review/copyText";
import { CopyWithReferences } from "@/features/review/CopyWithReferences";
import { TaskEmptyState, TaskHeader } from "@/features/runs/TaskHeader";
import { useTaskRuns } from "@/features/runs/useCaseRuns";
import { useRunDocuments } from "@/features/runs/useRunDocuments";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { SummaryView } from "./SummaryView";
import { useSaveClaim, useSaveOverview, useSummaryClaims, useSummaryVersions } from "./useSummary";

/** S-06 Summary tab (UF-05). */
export function SummaryTab() {
  const { t } = useTranslation();
  const { caseRow } = useWorkspace();
  const caseId = caseRow.id;
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [params] = useSearchParams();
  const [pickedId, setPickedId] = useState<string | null>(null);
  // History opens a specific result with ?run=.
  const runParam = params.get("run");

  const { succeeded, isLoading: runsLoading } = useTaskRuns(caseId, "summary");
  const { versions, isLoading: versionsLoading } = useSummaryVersions(
    caseId,
    succeeded.map((r) => r.id),
  );
  const current =
    versions.find((v) => v.id === pickedId) ?? (pickedId ? undefined : versions.find((v) => v.run_id === runParam)) ?? versions[0];

  const claims = useSummaryClaims(caseId, current?.id);
  const citations = useRunCitations(caseId, "summary", current?.run_id);
  const documents = useRunDocuments(current?.run_id);
  const saveOverview = useSaveOverview(caseId);
  const saveClaim = useSaveClaim(caseId, current?.id);
  const readOnly = caseRow.status === "archived";

  const loading = runsLoading || versionsLoading;

  async function onSaveOverview(text: string | null) {
    try {
      await saveOverview.mutateAsync({ id: current!.id, edited_overview: text });
      toast.success(text == null ? t("summary.revertedToast") : t("summary.savedToast"));
    } catch (err) {
      toast.error(errorText(t, err));
      throw err;
    }
  }

  async function onSaveClaim(id: string, text: string | null) {
    try {
      await saveClaim.mutateAsync({ id, patch: { edited_text: text } });
      toast.success(text == null ? t("summary.revertedToast") : t("summary.savedToast"));
    } catch (err) {
      toast.error(errorText(t, err));
      throw err;
    }
  }

  return (
    <div className="space-y-5">
      <TaskHeader
        caseRow={caseRow}
        task="summary"
        hasResult={!!current}
        checklistOpen={checklistOpen}
        onChecklistOpenChange={setChecklistOpen}
      >
        {versions.length > 1 && current && (
          <VersionPicker versions={versions} value={current.id} onChange={setPickedId} />
        )}
        {current && (
          <CopyWithReferences
            disabled={claims.isLoading || citations.isLoading}
            build={() =>
              summaryText(
                t,
                caseRow.title,
                current.edited_overview ?? current.overview,
                claims.data ?? [],
                citations.byOwner,
              )
            }
          />
        )}
      </TaskHeader>

      {loading ? (
        <SummarySkeleton />
      ) : !current ? (
        <TaskEmptyState caseRow={caseRow} task="summary" onStart={() => setChecklistOpen(true)} />
      ) : (
        <>
          {current.id !== versions[0].id && (
            <p className="rounded-xl bg-secondary px-4 py-2.5 text-sm">
              {t("summary.olderVersion", { n: formatNumber(versions[0].version) })}
            </p>
          )}
          {claims.isLoading ? (
            <SummarySkeleton />
          ) : (
            <SummaryView
              key={current.id}
              overview={current.overview}
              editedOverview={current.edited_overview}
              claims={claims.data ?? []}
              citations={citations.byOwner}
              documents={documents.data}
              readOnly={readOnly}
              onSaveOverview={onSaveOverview}
              onSaveClaim={onSaveClaim}
            />
          )}
        </>
      )}
    </div>
  );
}

function VersionPicker({
  versions,
  value,
  onChange,
}: {
  versions: CaseSummary[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="min-w-52 bg-card" aria-label={t("summary.versions")}>
        <History className="size-4 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {versions.map((v, i) => (
          <SelectItem key={v.id} value={v.id}>
            {t("summary.versionLabel", { n: formatNumber(v.version), date: formatDate(v.created_at) })}
            {i === 0 && <span className="ms-1 text-xs text-muted-foreground">({t("summary.latest")})</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="space-y-5">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}
