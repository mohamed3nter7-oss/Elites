import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenText,
  CalendarClock,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  ExternalLink,
  FileText,
  History,
  Loader2,
  MessageCircleQuestion,
  OctagonX,
  RotateCw,
  Scale,
  ScrollText,
  Square,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { RUN_HISTORY_COLUMNS, type CaseRow, type RunHistoryRow, type RunRow, type RunStatus, type TaskType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useOpenSource } from "@/features/review/citations";
import { runErrorText } from "@/features/runs/RunStatusCard";
import { useCaseRuns, useRunAction } from "@/features/runs/useCaseRuns";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";

const TASKS: TaskType[] = ["summary", "timeline", "retrieval", "analysis", "ask"];

const TASK_ICON: Record<TaskType, LucideIcon> = {
  summary: ScrollText,
  timeline: CalendarClock,
  retrieval: Scale,
  analysis: BookOpenText,
  ask: MessageCircleQuestion,
};

/** Where a run's result lives. Q&A has one thread, so it needs no run id. */
const RESULT_TAB: Record<TaskType, string> = {
  summary: "summary",
  timeline: "timeline",
  retrieval: "legal",
  analysis: "analysis",
  ask: "ask",
};

const STATUS_STYLE: Record<RunStatus, { icon: LucideIcon; className: string; spin?: boolean }> = {
  queued: { icon: CircleDashed, className: "bg-secondary text-muted-foreground" },
  running: { icon: Loader2, className: "bg-primary/10 text-primary", spin: true },
  succeeded: { icon: CircleCheck, className: "bg-status-ready/10 text-status-ready" },
  failed: { icon: OctagonX, className: "bg-status-failed/10 text-status-failed" },
  canceled: { icon: CircleSlash, className: "bg-secondary text-muted-foreground" },
};

const historyKey = (caseId: string) => ["run-history", caseId] as const;

/** S-14 History tab (FR-I1): every run with its exact inputs, model and prompt version. */
export function HistoryTab() {
  const { caseRow } = useWorkspace();
  return <HistoryPanel caseRow={caseRow} />;
}

export function HistoryPanel({ caseRow }: { caseRow: Pick<CaseRow, "id" | "status"> }) {
  const { t } = useTranslation();
  const caseId = caseRow.id;
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | TaskType>("all");
  const live = useCaseRuns(caseId);

  const history = useQuery({
    queryKey: historyKey(caseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("run_history")
        .select(RUN_HISTORY_COLUMNS)
        .eq("case_id", caseId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as RunHistoryRow[];
    },
  });

  // A new run, or a run that finished, refreshes the frozen inputs and model details.
  const signature = (live.data ?? []).map((r) => `${r.id}:${r.status}:${r.attempt}`).join("|");
  const lastSignature = useRef<string | null>(null);
  useEffect(() => {
    if (lastSignature.current !== null && lastSignature.current !== signature) {
      void qc.invalidateQueries({ queryKey: historyKey(caseId) });
    }
    lastSignature.current = signature;
  }, [signature, caseId, qc]);

  // Status, attempt and timing come from the live runs list, so the page never lags Realtime.
  const rows = useMemo(() => {
    const byId = new Map((live.data ?? []).map((r) => [r.id, r]));
    return (history.data ?? []).map((h) => {
      const r = byId.get(h.run_id);
      return r
        ? {
            ...h,
            status: r.status,
            attempt: r.attempt,
            error_code: r.error_code,
            error_message: r.error_message,
            finished_at: r.finished_at,
            duration_ms: r.duration_ms,
          }
        : h;
    });
  }, [history.data, live.data]);

  const shown = filter === "all" ? rows : rows.filter((r) => r.task_type === filter);
  const readOnly = caseRow.status === "archived";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold">{t("history.title")}</h2>
          <p className="max-w-prose text-sm text-muted-foreground">{t("history.subtitle")}</p>
        </div>
        {rows.length > 0 && (
          <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <SelectTrigger className="min-w-44 bg-card" aria-label={t("history.allTypes")}>
              <History className="size-4 text-muted-foreground" aria-hidden />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("history.allTypes")}</SelectItem>
              {TASKS.map((task) => (
                <SelectItem key={task} value={task}>
                  {t(`history.tasks.${task}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {history.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card/60 p-10 text-center">
          <History className="size-9 text-muted-foreground" aria-hidden />
          <p className="text-muted-foreground">{t("history.empty")}</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground">{t("history.noMatch")}</p>
      ) : (
        <ul className="space-y-3">
          {shown.map((row) => (
            <HistoryRow key={row.run_id} caseId={caseId} row={row} readOnly={readOnly} />
          ))}
        </ul>
      )}
    </div>
  );
}

function HistoryRow({ caseId, row, readOnly }: { caseId: string; row: RunHistoryRow; readOnly: boolean }) {
  const { t } = useTranslation();
  const openSource = useOpenSource();
  const retry = useRunAction("retry");
  const cancel = useRunAction("cancel");
  const [expanded, setExpanded] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [retriedKey, setRetriedKey] = useState<string | null>(null);

  const Icon = TASK_ICON[row.task_type];
  const status = STATUS_STYLE[row.status];
  const StatusIcon = status.icon;
  const active = row.status === "queued" || row.status === "running";
  const question = row.task_type === "ask" && typeof row.params?.question === "string" ? row.params.question : null;
  const fromSummary = row.task_type === "retrieval" && !!row.params?.summary_id;
  const runRef = { id: row.run_id, case_id: caseId } as Pick<RunRow, "id" | "case_id">;
  const attemptKey = `${row.run_id}:${row.attempt}`;
  const openTo =
    row.task_type === "ask" ? `/cases/${caseId}/ask` : `/cases/${caseId}/${RESULT_TAB[row.task_type]}?run=${row.run_id}`;

  return (
    <li className="rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{t(`history.tasks.${row.task_type}`)}</h3>
            <span
              className={cn(
                "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-semibold",
                status.className,
              )}
            >
              <StatusIcon className={cn("size-3", status.spin && "animate-spin")} aria-hidden />
              {t(`runs.status.${row.status}`)}
            </span>
            {fromSummary && <span className="text-xs text-muted-foreground">{t("history.fromSummary")}</span>}
          </div>
          {question && (
            <p dir="auto" className="line-clamp-2 text-sm">
              {t("history.question", { q: question })}
            </p>
          )}
          <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <time dateTime={row.created_at}>{formatDateTime(row.created_at)}</time>
            {row.duration_ms != null && <span>{formatDuration(row.duration_ms)}</span>}
            <span>{t("history.files", { n: formatNumber(row.documents?.length ?? 0) })}</span>
            {row.note_count > 0 && <span>{t("history.notes", { n: formatNumber(row.note_count) })}</span>}
            {row.legal_source_count > 0 && <span>{t("history.legal", { n: formatNumber(row.legal_source_count) })}</span>}
          </p>
          {row.status === "failed" && (
            <p className="text-sm text-status-failed" title={row.error_message ?? undefined}>
              {runErrorText(t, row)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {row.status === "succeeded" && (
            <Button asChild size="sm">
              <Link to={openTo}>
                <ExternalLink className="size-4" aria-hidden />
                {t("history.open")}
              </Link>
            </Button>
          )}
          {row.status === "failed" && !readOnly && (
            <Button
              size="sm"
              variant="outline"
              disabled={retry.isPending || retriedKey === attemptKey}
              onClick={() =>
                retry.mutate(runRef, {
                  onSuccess: () => {
                    setRetriedKey(attemptKey);
                    toast.success(t("runs.retryToast"));
                  },
                  onError: (err) => toast.error(errorText(t, err)),
                })
              }
            >
              {retry.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCw className="size-4" aria-hidden />}
              {t("runs.retry")}
            </Button>
          )}
          {active && (
            <Button size="sm" variant="outline" onClick={() => setConfirmStop(true)} disabled={cancel.isPending}>
              <Square className="size-3.5" aria-hidden />
              {t("runs.cancel")}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls={`run-details-${row.run_id}`}
          >
            {t("common.details")}
            <ChevronDown className={cn("size-4 transition-transform", expanded && "rotate-180")} aria-hidden />
          </Button>
        </div>
      </div>

      {expanded && (
        <div id={`run-details-${row.run_id}`} className="mt-4 grid gap-4 border-t pt-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">
              {t("history.files", { n: formatNumber(row.documents?.length ?? 0) })}
            </p>
            <ul className="space-y-1">
              {(row.documents ?? []).map((d) => (
                <li key={d.document_id}>
                  <button
                    type="button"
                    onClick={() => openSource({ document_id: d.document_id, page_number: 1 })}
                    className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start text-sm hover:bg-secondary"
                  >
                    <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{d.file_name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <dl className="grid grid-cols-[auto_1fr] content-start gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">{t("history.model")}</dt>
            <dd className="font-mono text-xs break-all">{row.model_id ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("history.prompt")}</dt>
            <dd className="font-mono text-xs break-all">{row.prompt_version ?? "—"}</dd>
            <dt className="text-muted-foreground">{t("history.attempt")}</dt>
            <dd className="tabular-nums">{formatNumber(row.attempt)}</dd>
            <dt className="text-muted-foreground">{t("history.duration")}</dt>
            <dd>{row.duration_ms != null ? formatDuration(row.duration_ms) : "—"}</dd>
          </dl>
        </div>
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
              className="bg-status-failed text-white hover:bg-status-failed/90"
              onClick={() =>
                cancel.mutate(runRef, {
                  onSuccess: () => toast.success(t("runs.canceledToast")),
                  onError: (err) => toast.error(errorText(t, err)),
                })
              }
            >
              {t("runs.cancelConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
