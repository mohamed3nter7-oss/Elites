import { AlertCircle, FileStack } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/format";
import type { DocStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { DocumentRow } from "./DocumentRow";
import { UploadPanel } from "./UploadPanel";
import { useCaseDocuments } from "./useCaseDocuments";
import { useUploadQueue } from "./useUploadQueue";

const STAT_ORDER: DocStatus[] = ["ready", "processing", "needs_review", "failed"];
const STAT_DOT: Record<DocStatus, string> = {
  pending: "bg-status-pending",
  processing: "bg-status-processing",
  ready: "bg-status-ready",
  needs_review: "bg-status-review",
  failed: "bg-status-failed",
};

/** S-04: upload panel and the live list of the case's files (UF-03). */
export function FilesTab() {
  const { t } = useTranslation();
  const { caseRow } = useWorkspace();
  const archived = caseRow.status === "archived";
  const { data: docs, isLoading, isError, refetch } = useCaseDocuments(caseRow.id);
  const queue = useUploadQueue(caseRow.id);

  const counts = useMemo(() => {
    const c: Record<DocStatus, number> = { pending: 0, processing: 0, ready: 0, needs_review: 0, failed: 0 };
    for (const d of docs ?? []) c[d.status] += 1;
    // Pending is shown together with processing: for the lawyer both mean "wait".
    c.processing += c.pending;
    return c;
  }, [docs]);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section aria-labelledby="upload-heading" className="space-y-3">
        <div>
          <h2 id="upload-heading" className="text-lg font-semibold">
            {t("files.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("files.subtitle")}</p>
        </div>
        <UploadPanel
          disabled={archived}
          items={queue.items}
          onFiles={queue.add}
          onRetry={queue.retry}
          onUploadDuplicate={queue.uploadDuplicate}
          onRemove={queue.remove}
          onClearFinished={queue.clearFinished}
        />
      </section>

      <section aria-labelledby="list-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="list-heading" className="text-lg font-semibold">
            {t("files.listTitle")}
            {docs && docs.length > 0 && (
              <span className="ms-2 text-sm font-normal text-muted-foreground">({formatNumber(docs.length)})</span>
            )}
          </h2>
          {docs && docs.length > 0 && (
            <ul className="flex flex-wrap gap-2 text-xs">
              {STAT_ORDER.filter((s) => counts[s] > 0).map((s) => (
                <li key={s} className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1">
                  <span className={cn("size-2 rounded-full", STAT_DOT[s])} aria-hidden />
                  {t(`files.stats.${s}`)}
                  <span className="font-semibold tabular-nums">{formatNumber(counts[s])}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-2xl" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-8 text-center">
            <AlertCircle className="size-7 text-destructive" aria-hidden />
            <Button variant="outline" onClick={() => refetch()}>
              {t("common.tryAgain")}
            </Button>
          </div>
        ) : !docs || docs.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
            <FileStack className="size-8" aria-hidden />
            <p className="max-w-xs text-sm">{t("files.emptyList")}</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {docs.map((doc) => (
              <DocumentRow key={doc.id} doc={doc} readOnly={archived} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
