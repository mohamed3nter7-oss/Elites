import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileStack, Info, Loader2, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, errorText } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { CaseDocument, TaskType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DocStatusBadge } from "@/features/files/DocStatusBadge";
import { FileTypeIcon } from "@/features/files/FileTypeIcon";
import { documentsQuery } from "@/features/files/useCaseDocuments";
import { useStartRun, useTaskRuns } from "./useCaseRuns";

export type ChecklistTask = TaskType;

const SELECTABLE = new Set<CaseDocument["status"]>(["ready", "needs_review"]);
export const isSelectable = (d: CaseDocument) => SELECTABLE.has(d.status);

/** The ids a run was frozen with (run_documents / run_notes / run_legal_sources). */
export function useRunInputIds(
  table: "run_documents" | "run_notes" | "run_legal_sources",
  runId: string | null | undefined,
  enabled = true,
) {
  const column = table === "run_documents" ? "document_id" : table === "run_notes" ? "note_id" : "legal_source_id";
  return useQuery({
    queryKey: [table, runId],
    enabled: enabled && !!runId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select(column).eq("run_id", runId!);
      if (error) throw error;
      return (data as unknown as Record<string, string>[]).map((r) => r[column]);
    },
  });
}

/**
 * Selection state of S-05 (UF-04), shared by every screen that picks files:
 * only Ready / Needs review files can be ticked (FR-C1); files uploaded since the
 * previous run of the same kind are New and never pre-ticked (FR-C3); the rest of that
 * run's selection is pre-filled (P2). `fromRunId` pre-fills from a specific run instead
 * (re-run with modified inputs).
 */
export function useFileSelection(caseId: string, task: TaskType, open: boolean, fromRunId?: string | null) {
  const { latest } = useTaskRuns(caseId, task);
  const baseRunId = fromRunId ?? latest?.id ?? null;
  const baseAt = fromRunId ? null : (latest?.created_at ?? null);

  const docsQuery = useQuery({
    ...documentsQuery(caseId),
    enabled: open,
    refetchInterval: (q) =>
      open && (q.state.data ?? []).some((d) => d.status === "pending" || d.status === "processing") ? 5_000 : false,
  });
  const previous = useRunInputIds("run_documents", baseRunId, open);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [initialised, setInitialised] = useState(false);
  useEffect(() => {
    if (open) setInitialised(false);
  }, [open, baseRunId]);

  const docs = docsQuery.data;
  const previousIds = baseRunId ? previous.data : [];

  const newIds = useMemo(() => {
    if (!docs || !baseAt) return new Set<string>();
    const since = new Date(baseAt).getTime();
    return new Set(docs.filter((d) => new Date(d.uploaded_at).getTime() > since).map((d) => d.id));
  }, [docs, baseAt]);

  useEffect(() => {
    if (!open || initialised || !docs || previousIds === undefined) return;
    const prev = new Set(previousIds);
    setSelected(new Set(docs.filter((d) => isSelectable(d) && prev.has(d.id) && !newIds.has(d.id)).map((d) => d.id)));
    setInitialised(true);
  }, [open, initialised, docs, previousIds, newIds]);

  // A file that stopped being selectable (deleted, re-processing) drops out of the selection.
  useEffect(() => {
    if (!docs) return;
    setSelected((cur) => {
      const ok = new Set(docs.filter(isSelectable).map((d) => d.id));
      const next = new Set([...cur].filter((id) => ok.has(id)));
      return next.size === cur.size ? cur : next;
    });
  }, [docs]);

  return {
    docs,
    loading: docsQuery.isLoading || (!!baseRunId && previous.isLoading),
    selected,
    setSelected,
    newIds,
    prefilled: !!baseRunId && (previousIds?.length ?? 0) > 0,
    refetchDocs: docsQuery.refetch,
  };
}

/**
 * A new key every time a start dialog opens: a double click or a network retry reuses it,
 * so the server returns the same run instead of starting a second one.
 */
export function useIdempotencyKey(open: boolean) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (open) setKey(crypto.randomUUID());
  }, [open]);
  const renew = useCallback(() => setKey(crypto.randomUUID()), []);
  return { key, renew };
}

/** Toasts and recovery shared by every start button. */
export function useStartRunHandlers(onDone: (runId: string) => void, renewKey: () => void, refetchDocs: () => void) {
  const { t } = useTranslation();
  return {
    onSuccess: (res: { run_id: string; status: string }) => {
      if (res.status === "failed") toast.warning(t("runs.startedFailedToast"));
      else toast.success(t("runs.startedToast"));
      onDone(res.run_id);
    },
    onError: (err: unknown) => {
      toast.error(errorText(t, err));
      if (err instanceof ApiError && err.code === "invalid_selection") refetchDocs();
      // The request failed before a run existed; a fresh key lets the lawyer try again.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) renewKey();
    },
  };
}

/** S-05 as a dialog: pick files, then start the task with them. */
export function FileChecklist({
  caseId,
  task,
  open,
  onOpenChange,
  onStarted,
  params,
}: {
  caseId: string;
  task: ChecklistTask;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStarted?: (runId: string) => void;
  params?: Record<string, unknown>;
}) {
  const sel = useFileSelection(caseId, task, open);
  const idem = useIdempotencyKey(open);
  const startRun = useStartRun();
  const handlers = useStartRunHandlers(
    (runId) => {
      onOpenChange(false);
      onStarted?.(runId);
    },
    idem.renew,
    () => void sel.refetchDocs(),
  );

  function start() {
    startRun.mutate(
      { case_id: caseId, task_type: task, document_ids: [...sel.selected], params, idempotency_key: idem.key },
      handlers,
    );
  }

  return (
    <ChecklistDialogView
      task={task}
      open={open}
      onOpenChange={onOpenChange}
      caseId={caseId}
      docs={sel.docs}
      loading={sel.loading}
      selected={sel.selected}
      onSelectedChange={sel.setSelected}
      newIds={sel.newIds}
      prefilled={sel.prefilled}
      busy={startRun.isPending}
      onStart={start}
    />
  );
}

/** Presentational dialog of S-05, also used by the development preview. */
export function ChecklistDialogView({
  task,
  open,
  onOpenChange,
  caseId,
  docs,
  loading,
  selected,
  onSelectedChange,
  newIds,
  prefilled,
  busy,
  onStart,
}: {
  task: ChecklistTask;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  caseId: string;
  docs: CaseDocument[] | undefined;
  loading: boolean;
  selected: Set<string>;
  onSelectedChange: (next: Set<string>) => void;
  newIds: Set<string>;
  prefilled: boolean;
  busy: boolean;
  onStart: () => void;
}) {
  const { t } = useTranslation();
  const hasDocs = (docs ?? []).length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="space-y-2 border-b p-5 text-start sm:p-6">
          <DialogTitle className="text-xl">{t(`checklist.title.${task}`)}</DialogTitle>
          <DialogDescription>{t("checklist.description")}</DialogDescription>
        </DialogHeader>

        <FileSelectList
          caseId={caseId}
          docs={docs}
          loading={loading}
          selected={selected}
          onSelectedChange={onSelectedChange}
          newIds={newIds}
          prefilled={prefilled}
          onNavigateAway={() => onOpenChange(false)}
          scroll
        />

        <DialogFooter className="flex-row items-center gap-3 border-t p-4 sm:justify-between sm:px-6">
          <p className="hidden text-xs text-muted-foreground sm:block">
            {selected.size === 0 && hasDocs ? t("checklist.zeroHint") : null}
          </p>
          <div className="flex flex-1 justify-end gap-2 sm:flex-none">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button onClick={onStart} disabled={selected.size === 0 || busy} className="min-w-36">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              {busy ? t("checklist.starting") : t(`checklist.start.${task}`)}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The file list of S-05: select all / clear all, live count, and one row per file. */
export function FileSelectList({
  caseId,
  docs,
  loading,
  selected,
  onSelectedChange,
  newIds,
  prefilled,
  onNavigateAway,
  scroll,
}: {
  caseId: string;
  docs: CaseDocument[] | undefined;
  loading: boolean;
  selected: Set<string>;
  onSelectedChange: (next: Set<string>) => void;
  newIds: Set<string>;
  prefilled: boolean;
  onNavigateAway: () => void;
  /** Let the list scroll inside a fixed-height dialog. */
  scroll?: boolean;
}) {
  const { t } = useTranslation();
  const list = docs ?? [];
  const selectable = list.filter(isSelectable);
  const allTicked = selectable.length > 0 && selectable.every((d) => selected.has(d.id));
  const someTicked = selectable.some((d) => selected.has(d.id));

  // Ready files first, then the ones that cannot be used yet.
  const ordered = [...list].sort((a, b) => Number(isSelectable(b)) - Number(isSelectable(a)));

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    onSelectedChange(next);
  }

  if (loading) {
    return (
      <div className="space-y-3 p-5 sm:p-6">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (list.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 p-10 text-center">
        <FileStack className="size-10 text-muted-foreground" aria-hidden />
        <p className="max-w-sm text-muted-foreground">{t("checklist.empty")}</p>
        <Button asChild variant="outline" onClick={onNavigateAway}>
          <Link to={`/cases/${caseId}/files`}>{t("checklist.goToFiles")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-secondary/40 px-5 py-3 sm:px-6">
        <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
          <Checkbox
            checked={allTicked ? true : someTicked ? "indeterminate" : false}
            onCheckedChange={(v) => onSelectedChange(v === true ? new Set(selectable.map((d) => d.id)) : new Set())}
            disabled={selectable.length === 0}
            aria-label={t("common.selectAll")}
          />
          {t("common.selectAll")}
        </label>
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0"
          onClick={() => onSelectedChange(new Set())}
          disabled={!someTicked}
        >
          {t("common.clearAll")}
        </Button>
        <span className="ms-auto text-sm font-medium tabular-nums" aria-live="polite">
          {t("checklist.selected", { n: formatNumber(selected.size), total: formatNumber(selectable.length) })}
        </span>
      </div>

      <p className="flex items-start gap-2 px-5 pt-4 text-sm text-muted-foreground sm:px-6">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        {selectable.length === 0 ? t("checklist.noneReady") : prefilled ? t("checklist.prefilled") : t("checklist.firstRun")}
      </p>

      <ul className={cn("space-y-2 p-5 sm:p-6", scroll && "min-h-0 flex-1 overflow-y-auto")}>
        {ordered.map((doc) => (
          <ChecklistRow
            key={doc.id}
            doc={doc}
            checked={selected.has(doc.id)}
            isNew={newIds.has(doc.id)}
            onToggle={(on) => toggle(doc.id, on)}
          />
        ))}
      </ul>
    </>
  );
}

function ChecklistRow({
  doc,
  checked,
  isNew,
  onToggle,
}: {
  doc: CaseDocument;
  checked: boolean;
  isNew: boolean;
  onToggle: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const usable = isSelectable(doc);
  const id = `check-${doc.id}`;
  const meta = [
    doc.page_count ? t("checklist.pages", { count: doc.page_count, n: formatNumber(doc.page_count) }) : null,
    !usable ? t(`checklist.unavailable.${doc.status}`, { defaultValue: "" }) || null : null,
  ].filter(Boolean);

  return (
    <li>
      <label
        htmlFor={id}
        className={cn(
          "flex items-center gap-3 rounded-xl border p-3 transition-colors",
          usable ? "cursor-pointer hover:bg-secondary/50" : "cursor-not-allowed bg-muted/40 opacity-70",
          checked && "border-primary/40 bg-primary/[0.04]",
        )}
      >
        <Checkbox id={id} checked={checked} disabled={!usable} onCheckedChange={(v) => onToggle(v === true)} />
        <FileTypeIcon mime={doc.mime_type} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-medium" title={doc.file_name}>
              {doc.file_name}
            </span>
            {isNew && (
              <span
                className="shrink-0 rounded-full bg-brass/25 px-2 py-px text-[11px] font-semibold text-brass-ink"
                title={t("checklist.newHint")}
              >
                {t("common.new")}
              </span>
            )}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {meta.join(" · ")}
            {doc.pages_flagged > 0 && (
              <span className="inline-flex items-center gap-1 text-warn-ink">
                <AlertTriangle className="size-3" aria-hidden />
                {t("checklist.flagged", { n: formatNumber(doc.pages_flagged) })}
              </span>
            )}
          </span>
        </span>
        <DocStatusBadge status={doc.status} />
      </label>
    </li>
  );
}
