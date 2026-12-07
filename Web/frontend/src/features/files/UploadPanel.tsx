import { AlertTriangle, Check, Copy, Loader2, RotateCw, Upload, X } from "lucide-react";
import { useDropzone } from "react-dropzone";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ACCEPT, detectMime } from "@/lib/files";
import { formatBytes, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FileTypeIcon } from "./FileTypeIcon";
import type { QueueItem } from "./useUploadQueue";

interface Props {
  disabled: boolean;
  items: QueueItem[];
  onFiles: (files: File[]) => void;
  onRetry: (key: string) => void;
  onUploadDuplicate: (key: string) => void;
  onRemove: (key: string) => void;
  onClearFinished: () => void;
}

/**
 * Upload panel modelled on 21st.dev "File Drop": a dashed drop area, an aggregate
 * progress line, then one row per file with its own progress, retry and remove.
 * Rejected files are not dropped silently: they appear as rows with the reason.
 */
export function UploadPanel({ disabled, items, onFiles, onRetry, onUploadDuplicate, onRemove, onClearFinished }: Props) {
  const { t } = useTranslation();
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept: ACCEPT,
    disabled,
    noClick: true,
    multiple: true,
    // Validation happens in the queue so every file gets a visible row and message.
    onDrop: (accepted, rejected) => onFiles([...accepted, ...rejected.map((r) => r.file)]),
  });

  const total = items.length;
  const done = items.filter((it) => it.stage === "done").length;
  const failed = items.filter((it) => it.stage === "error").length;
  const overall =
    total === 0
      ? 0
      : items.reduce((sum, it) => sum + (it.stage === "done" ? 1 : it.stage === "uploading" ? it.progress * 0.9 : 0), 0) /
        total;

  return (
    <div className="space-y-3">
      <div
        {...getRootProps({
          className: cn(
            "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
            disabled
              ? "cursor-not-allowed border-border bg-muted/40 opacity-70"
              : isDragActive
                ? "border-primary bg-accent"
                : "border-input bg-card hover:border-primary/40 hover:bg-secondary/40",
          ),
        })}
      >
        <input {...getInputProps()} aria-label={t("files.browse")} />
        <span
          className={cn(
            "mb-4 flex size-14 items-center justify-center rounded-2xl border bg-card shadow-sm transition-transform",
            isDragActive && "scale-110",
          )}
        >
          <Upload className="size-6 text-primary" aria-hidden />
        </span>
        <p className="text-base font-semibold">
          {disabled ? t("files.archivedNoUpload") : isDragActive ? t("files.dropActive") : t("files.dropTitle")}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{t("files.dropHint")}</p>
        {!disabled && (
          <Button type="button" variant="outline" className="mt-5" onClick={open}>
            {t("files.browse")}
          </Button>
        )}
      </div>

      {total > 0 && (
        <div className="space-y-2" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">
              {t("files.queueSummary", { done: formatNumber(done), total: formatNumber(total) })}
            </span>
            <span className="flex items-center gap-3">
              {failed > 0 && (
                <span className="text-status-failed">{t("files.queueFailed", { n: formatNumber(failed) })}</span>
              )}
              {(done > 0 || failed > 0) && (
                <button
                  type="button"
                  onClick={onClearFinished}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {t("files.clearFinished")}
                </button>
              )}
            </span>
          </div>
          <Progress value={overall * 100} className="h-1.5" />

          <ul className="space-y-2">
            {items.map((item) => (
              <QueueRow
                key={item.key}
                item={item}
                onRetry={() => onRetry(item.key)}
                onUploadDuplicate={() => onUploadDuplicate(item.key)}
                onRemove={() => onRemove(item.key)}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function QueueRow({
  item,
  onRetry,
  onUploadDuplicate,
  onRemove,
}: {
  item: QueueItem;
  onRetry: () => void;
  onUploadDuplicate: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const mime = detectMime(item.file) ?? item.file.type;
  const percent = Math.round(item.progress * 100);
  const busy = item.stage === "checking" || item.stage === "uploading" || item.stage === "registering" || item.stage === "queued";

  const stageText =
    item.stage === "uploading"
      ? t("files.stage.uploading", { percent: formatNumber(percent) })
      : item.stage === "checking" || item.stage === "queued"
        ? t("files.stage.checking")
        : item.stage === "registering"
          ? t("files.stage.registering")
          : item.stage === "done"
            ? t("files.stage.done")
            : item.stage === "error"
              ? t("files.stage.error")
              : null;

  return (
    <li
      className={cn(
        "rounded-xl border bg-card p-3",
        item.stage === "error" && "border-status-failed/30",
        item.stage === "duplicate" && "border-status-review/40",
      )}
    >
      <div className="flex items-center gap-3">
        <FileTypeIcon mime={mime} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={item.file.name}>
            {item.file.name}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatBytes(item.file.size)}
            {stageText && (
              <>
                {" · "}
                <span className={cn(item.stage === "done" && "text-status-ready", item.stage === "error" && "text-status-failed")}>
                  {stageText}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />}
          {item.stage === "done" && <Check className="size-4 text-status-ready" aria-hidden />}
          {item.stage === "error" && (
            <>
              <AlertTriangle className="size-4 text-status-failed" aria-hidden />
              <Button variant="ghost" size="icon" className="size-8" onClick={onRetry} aria-label={t("common.retry")}>
                <RotateCw className="size-4" />
              </Button>
            </>
          )}
          {!busy && (
            <Button variant="ghost" size="icon" className="size-8" onClick={onRemove} aria-label={t("common.remove")}>
              <X className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {item.stage === "uploading" && <Progress value={percent} className="mt-3 h-1.5" />}

      {item.stage === "error" && item.errorCode && (
        <p className="mt-2 text-sm text-status-failed">
          {t(`errors.${item.errorCode}`, { defaultValue: t("errors.internal_error") })}
        </p>
      )}

      {item.stage === "duplicate" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-status-review/10 p-2.5">
          <Copy className="size-4 shrink-0 text-warn-ink" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">{t("files.stage.duplicate", { name: item.duplicateOf })}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onUploadDuplicate}>
              {t("files.uploadAnyway")}
            </Button>
            <Button size="sm" variant="ghost" onClick={onRemove}>
              {t("files.skip")}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
