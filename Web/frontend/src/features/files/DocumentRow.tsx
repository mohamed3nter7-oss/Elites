import { AlertTriangle, ExternalLink, Loader2, RotateCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { apiFetch, errorText } from "@/lib/api";
import { formatBytes, formatDate, formatNumber } from "@/lib/format";
import type { CaseDocument } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DocStatusBadge } from "./DocStatusBadge";
import { FileTypeIcon } from "./FileTypeIcon";
import { useDeleteDocument } from "./useCaseDocuments";

export function DocumentRow({ doc, readOnly = false }: { doc: CaseDocument; readOnly?: boolean }) {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useDeleteDocument(doc.case_id);

  function deleteFile() {
    remove.mutate(doc.id, {
      onSuccess: () => {
        toast.success(t("files.deletedToast"));
        setConfirmDelete(false);
      },
      onError: (err) => toast.error(errorText(t, err)),
    });
  }

  async function openOriginal() {
    // Open the tab synchronously so popup blockers allow it, then point it at the signed link.
    const tab = window.open("", "_blank");
    setOpening(true);
    try {
      const { signed_url } = await apiFetch<{ signed_url: string }>(`/api/documents/${doc.id}/signed-url`);
      if (tab) {
        tab.opener = null;
        tab.location.href = signed_url;
      } else {
        window.location.assign(signed_url);
      }
    } catch (err) {
      tab?.close();
      toast.error(errorText(t, err));
    } finally {
      setOpening(false);
    }
  }

  async function retry() {
    setRetrying(true);
    try {
      await apiFetch(`/api/documents/${doc.id}/retry`, { method: "POST" });
      toast.success(t("files.retryStarted"));
    } catch (err) {
      toast.error(errorText(t, err));
    } finally {
      setRetrying(false);
    }
  }

  const total = doc.page_count ?? 0;
  const showProgress = doc.status === "processing";
  const percent = total > 0 ? Math.min(100, Math.round((doc.pages_done / total) * 100)) : 0;

  const pagesText =
    doc.status === "processing" || doc.status === "pending"
      ? total > 0
        ? t("files.pages", { done: formatNumber(doc.pages_done), total: formatNumber(total) })
        : doc.status === "processing"
          ? t("files.pagesUnknown")
          : null
      : doc.page_count
        ? t("files.pagesDone", { n: formatNumber(doc.page_count) })
        : null;

  return (
    <li className="rounded-2xl border bg-card p-4 transition-all duration-200 hover:-translate-y-px hover:shadow-md animate-in fade-in slide-in-from-bottom-1 motion-reduce:animate-none">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <FileTypeIcon mime={doc.mime_type} />
          <div className="min-w-0">
            <p className="truncate font-medium" title={doc.file_name}>
              {doc.file_name}
            </p>
            <p className="text-xs text-muted-foreground">
              {[formatBytes(doc.size_bytes), pagesText, t("files.uploadedOn", { date: formatDate(doc.uploaded_at) })]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <DocStatusBadge status={doc.status} />
          {doc.pages_flagged > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full border border-status-review/40 px-2.5 text-xs font-medium text-warn-ink"
                >
                  <AlertTriangle className="size-3.5" aria-hidden />
                  {t("files.flagged", { n: formatNumber(doc.pages_flagged) })}
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-64 text-start">{t("files.flaggedHint")}</TooltipContent>
            </Tooltip>
          )}
        </div>

        <div className="flex items-center gap-2 sm:ms-auto">
          {doc.status === "failed" && (
            <Button size="sm" onClick={retry} disabled={retrying}>
              {retrying ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCw className="size-4" aria-hidden />}
              {t("files.retry")}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={openOriginal} disabled={opening}>
            {opening ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ExternalLink className="size-4" aria-hidden />}
            {opening ? t("files.opening") : t("files.open")}
          </Button>
          {!readOnly && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmDelete(true)}
                  aria-label={t("files.delete")}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("files.delete")}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {showProgress && (
        <Progress
          value={total > 0 ? percent : undefined}
          className={cn("mt-3 h-1.5", total === 0 && "animate-pulse")}
          aria-label={pagesText ?? undefined}
        />
      )}

      {doc.status_message && (doc.status === "failed" || doc.status === "needs_review") && (
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-sm",
            doc.status === "failed" ? "bg-status-failed/10 text-status-failed" : "bg-status-review/10",
          )}
          dir="auto"
        >
          {doc.status_message}
        </p>
      )}
      <ConfirmDeleteDialog
        open={confirmDelete}
        busy={remove.isPending}
        onOpenChange={setConfirmDelete}
        onConfirm={deleteFile}
        title={t("files.deleteTitle", { name: doc.file_name })}
        body={
          <>
            <p>{t("files.deleteBody")}</p>
            <p className="font-medium text-foreground">{t("common.cannotUndo")}</p>
          </>
        }
      />
    </li>
  );
}
