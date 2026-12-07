import { CircleDashed, Loader2, OctagonX, RotateCw, Sparkles, Square, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { errorText } from "@/lib/api";
import { formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import type { RunRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useRunAction } from "./useCaseRuns";

/** A translated reason for a failed run; the English message from n8n stays in the tooltip. */
export function runErrorText(t: (k: string, o?: Record<string, unknown>) => string, run: Pick<RunRow, "error_code">) {
  const code = run.error_code ?? "";
  const key = code.startsWith("stale_") ? "stale_run" : code;
  return t(`runs.errors.${key}`, { defaultValue: t("runs.errors.generic") });
}

/**
 * Live state of a task's newest run (UF-05 step 3, UF-13): queued, running with
 * progress and Stop, or failed with the reason and Retry. Hidden for other states.
 */
export function RunStatusCard({ run, className }: { run: RunRow; className?: string }) {
  const { t } = useTranslation();
  const cancel = useRunAction("cancel");
  const retry = useRunAction("retry");
  const [confirmStop, setConfirmStop] = useState(false);
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  // After a retry the run stays Failed until n8n starts it (attempt + 1). Until then the
  // button stays disabled, so a second click cannot start the workflow twice.
  const [retriedKey, setRetriedKey] = useState<string | null>(null);
  const attemptKey = `${run.id}:${run.attempt}`;

  if (run.status === "succeeded" || run.status === "canceled" || hiddenId === run.id) return null;

  const failed = run.status === "failed";
  const running = run.status === "running";
  const percent = Math.max(0, Math.min(100, run.progress ?? 0));

  function doCancel() {
    cancel.mutate(run, {
      onSuccess: () => toast.success(t("runs.canceledToast")),
      onError: (err) => toast.error(errorText(t, err)),
      onSettled: () => setConfirmStop(false),
    });
  }

  function doRetry() {
    retry.mutate(run, {
      onSuccess: () => {
        setRetriedKey(attemptKey);
        toast.success(t("runs.retryToast"));
      },
      onError: (err) => toast.error(errorText(t, err)),
    });
  }
  const retrying = retry.isPending || retriedKey === attemptKey;

  return (
    <section
      role="status"
      aria-live="polite"
      className={cn(
        "relative overflow-hidden rounded-2xl border bg-card p-4 sm:p-5",
        failed ? "border-status-failed/30" : "border-status-processing/25",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-0 start-0 w-1", failed ? "bg-status-failed" : "bg-status-processing")}
      />
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl",
            failed ? "bg-status-failed/10 text-status-failed" : "bg-status-processing/10 text-status-processing",
          )}
        >
          {failed ? (
            <OctagonX className="size-5" aria-hidden />
          ) : running ? (
            <Sparkles className="size-5 animate-pulse" aria-hidden />
          ) : (
            <CircleDashed className="size-5 animate-spin [animation-duration:3s]" aria-hidden />
          )}
        </span>

        <div className="min-w-0 flex-1 basis-60 space-y-1">
          <p className="font-semibold">
            {failed ? t("runs.failedTitle") : t(`runs.status.${run.status}`)}
            {running && run.progress != null && run.progress > 0 && (
              <span className="ms-2 text-sm font-medium text-muted-foreground tabular-nums">
                {formatPercent(percent)}
              </span>
            )}
          </p>
          <p className="text-sm text-muted-foreground" title={failed ? (run.error_message ?? undefined) : undefined}>
            {failed ? runErrorText(t, run) : running ? t("runs.runningBody") : t("runs.queuedBody")}
          </p>
          <p className="text-xs text-muted-foreground">
            {[
              t("runs.startedAt", { time: formatDateTime(run.started_at ?? run.created_at) }),
              run.attempt > 1 ? t("runs.attempt", { n: formatNumber(run.attempt) }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:ms-auto">
          {failed ? (
            <>
              <Button size="sm" onClick={doRetry} disabled={retrying}>
                {retrying ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <RotateCw className="size-4" aria-hidden />
                )}
                {t("runs.retry")}
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => setHiddenId(run.id)}
                aria-label={t("runs.dismiss")}
                title={t("runs.dismiss")}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirmStop(true)} disabled={cancel.isPending}>
              <Square className="size-3.5" aria-hidden />
              {t("runs.cancel")}
            </Button>
          )}
        </div>
      </div>

      {!failed && (
        <Progress
          value={running && percent > 0 ? percent : undefined}
          className={cn("mt-4 h-1.5", !(running && percent > 0) && "animate-pulse")}
          aria-label={t(`runs.status.${run.status}`)}
        />
      )}

      <AlertDialog open={confirmStop} onOpenChange={setConfirmStop}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("runs.cancelTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("runs.cancelBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("runs.keepRunning")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                doCancel();
              }}
              disabled={cancel.isPending}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {cancel.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {t("runs.cancelConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
