import { Info, Loader2, Scale, Sparkles, StickyNote } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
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
import { formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { legalReference, LegalStatusBadge } from "@/features/legal/LegalBits";
import { useAcceptedSources } from "@/features/legal/useLegal";
import { useNotes } from "@/features/notes/useNotes";
import {
  FileSelectList,
  useFileSelection,
  useIdempotencyKey,
  useRunInputIds,
  useStartRunHandlers,
} from "@/features/runs/FileChecklist";
import { useStartRun } from "@/features/runs/useCaseRuns";

/**
 * S-11 setup (UF-09): files, accepted legal sources (all ticked) and notes (none ticked).
 * Nothing runs until the lawyer clicks "Run analysis". Without accepted sources the
 * lawyer either runs retrieval first or says explicitly to go on without them.
 * `fromRunId` pre-fills every choice from an earlier analysis (re-run with modified inputs).
 */
export function AnalysisSetupDialog({
  caseId,
  open,
  onOpenChange,
  fromRunId,
  onStarted,
}: {
  caseId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromRunId?: string | null;
  onStarted?: (runId: string) => void;
}) {
  const { t } = useTranslation();
  const sel = useFileSelection(caseId, "analysis", open, fromRunId);
  const accepted = useAcceptedSources(caseId, open);
  const notes = useNotes(caseId, open);
  const prevLegal = useRunInputIds("run_legal_sources", fromRunId, open);
  const prevNotes = useRunInputIds("run_notes", fromRunId, open);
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

  const [legal, setLegal] = useState<Set<string>>(new Set());
  const [noteIds, setNoteIds] = useState<Set<string>>(new Set());
  const [skipLegal, setSkipLegal] = useState(false);
  const [ready, setReady] = useState(false);

  const sources = accepted.data;
  const noteList = notes.data;
  const prevLegalIds = fromRunId ? prevLegal.data : [];
  const prevNoteIds = fromRunId ? prevNotes.data : [];

  useEffect(() => {
    if (open) setReady(false);
  }, [open, fromRunId]);

  useEffect(() => {
    if (!open || ready || !sources || !noteList || prevLegalIds === undefined || prevNoteIds === undefined) return;
    if (fromRunId) {
      const okLegal = new Set(sources.map((s) => s.legal_source_id));
      const okNotes = new Set(noteList.map((n) => n.id));
      setLegal(new Set(prevLegalIds.filter((id) => okLegal.has(id))));
      setNoteIds(new Set(prevNoteIds.filter((id) => okNotes.has(id))));
      setSkipLegal(prevLegalIds.length === 0 && sources.length === 0);
    } else {
      setLegal(new Set(sources.map((s) => s.legal_source_id)));
      setNoteIds(new Set());
      setSkipLegal(false);
    }
    setReady(true);
  }, [open, ready, sources, noteList, prevLegalIds, prevNoteIds, fromRunId]);

  const legalOk = legal.size > 0 || skipLegal;
  const canRun = ready && sel.selected.size > 0 && legalOk && !startRun.isPending;
  const busy = startRun.isPending;

  function run() {
    startRun.mutate(
      {
        case_id: caseId,
        task_type: "analysis",
        document_ids: [...sel.selected],
        legal_source_ids: skipLegal ? [] : [...legal],
        note_ids: [...noteIds],
        params: { analysis_type: "criminal_defense", ...(skipLegal ? { skip_legal: true } : {}) },
        parent_run_id: fromRunId ?? undefined,
        idempotency_key: idem.key,
      },
      handlers,
    );
  }

  const summary = useMemo(
    () =>
      t("analysis.inputsSummary", {
        files: formatNumber(sel.selected.size),
        legal: skipLegal ? t("analysis.withoutLegalShort") : formatNumber(legal.size),
        notes: formatNumber(noteIds.size),
      }),
    [t, sel.selected.size, skipLegal, legal.size, noteIds.size],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[min(52rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="space-y-2 border-b p-5 text-start sm:p-6">
          <DialogTitle className="text-xl">{fromRunId ? t("analysis.rerun") : t("analysis.setupTitle")}</DialogTitle>
          <DialogDescription>{t("analysis.setupBody")}</DialogDescription>
          <p className="text-sm">
            <span className="text-muted-foreground">{t("analysis.type")}: </span>
            <span className="font-medium">{t("analysis.typeDefault")}</span>
          </p>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <Step n={1} title={t("analysis.stepFiles")}>
            <div className="-mx-5 sm:-mx-6">
              <FileSelectList
                caseId={caseId}
                docs={sel.docs}
                loading={sel.loading}
                selected={sel.selected}
                onSelectedChange={sel.setSelected}
                newIds={sel.newIds}
                prefilled={sel.prefilled}
                onNavigateAway={() => onOpenChange(false)}
              />
            </div>
          </Step>

          <Step n={2} title={t("analysis.stepLegal")}>
            {!ready ? (
              <Skeleton className="h-20 rounded-xl" />
            ) : (sources ?? []).length === 0 ? (
              <NoLegal caseId={caseId} skipLegal={skipLegal} onSkip={setSkipLegal} onLeave={() => onOpenChange(false)} />
            ) : (
              <div className="space-y-3">
                <SelectBar
                  total={sources!.length}
                  selected={legal.size}
                  onAll={(on) => {
                    setLegal(on ? new Set(sources!.map((s) => s.legal_source_id)) : new Set());
                    if (on) setSkipLegal(false);
                  }}
                />
                <ul className="space-y-2">
                  {sources!.map((s) => {
                    const src = s.legal_sources!;
                    const checked = legal.has(s.legal_source_id);
                    return (
                      <CheckRow
                        key={s.legal_source_id}
                        id={`legal-${s.legal_source_id}`}
                        checked={checked}
                        onChange={(on) => {
                          const next = new Set(legal);
                          if (on) next.add(s.legal_source_id);
                          else next.delete(s.legal_source_id);
                          setLegal(next);
                          if (on) setSkipLegal(false);
                        }}
                        icon={<Scale className="size-4 text-primary" aria-hidden />}
                        title={legalReference(t, src) || src.title}
                        meta={legalReference(t, src) ? src.title : undefined}
                        badge={<LegalStatusBadge source={src} />}
                      />
                    );
                  })}
                </ul>
                {legal.size === 0 && (
                  <div className="space-y-2 rounded-xl bg-status-review/10 px-4 py-3 text-sm">
                    <p>{t("analysis.legalAllUnticked")}</p>
                    <SkipLegal checked={skipLegal} onChange={setSkipLegal} />
                  </div>
                )}
              </div>
            )}
          </Step>

          <Step n={3} title={t("analysis.stepNotes")} optional>
            {!ready ? (
              <Skeleton className="h-16 rounded-xl" />
            ) : (noteList ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("analysis.notesNone")}</p>
            ) : (
              <div className="space-y-3">
                <p className="flex items-start gap-2 text-sm text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {t("analysis.notesHint")}
                </p>
                <ul className="space-y-2">
                  {noteList!.map((n) => (
                    <CheckRow
                      key={n.id}
                      id={`note-${n.id}`}
                      checked={noteIds.has(n.id)}
                      onChange={(on) => {
                        const next = new Set(noteIds);
                        if (on) next.add(n.id);
                        else next.delete(n.id);
                        setNoteIds(next);
                      }}
                      icon={<StickyNote className="size-4 text-muted-foreground" aria-hidden />}
                      title={n.body}
                      meta={formatDateTime(n.created_at)}
                      clamp
                    />
                  ))}
                </ul>
              </div>
            )}
          </Step>
        </div>

        <DialogFooter className="flex-col items-stretch gap-3 border-t p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-sm font-medium tabular-nums" aria-live="polite">
            {summary}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button onClick={run} disabled={!canRun} className="min-w-36">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              {busy ? t("checklist.starting") : t("analysis.run")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Step({ n, title, optional, children }: { n: number; title: string; optional?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <section className="space-y-3 border-b px-5 py-5 last:border-b-0 sm:px-6">
      <h3 className="flex items-center gap-2.5 font-semibold">
        <span className="grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {formatNumber(n)}
        </span>
        {title}
        {optional && <span className="text-xs font-normal text-muted-foreground">({t("analysis.optional")})</span>}
      </h3>
      {children}
    </section>
  );
}

function NoLegal({
  caseId,
  skipLegal,
  onSkip,
  onLeave,
}: {
  caseId: string;
  skipLegal: boolean;
  onSkip: (v: boolean) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 rounded-xl border border-dashed p-4">
      <p className="text-sm">{t("analysis.legalNone")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="outline" size="sm" onClick={onLeave}>
          <Link to={`/cases/${caseId}/legal`}>
            <Scale className="size-4" aria-hidden />
            {t("analysis.runRetrievalFirst")}
          </Link>
        </Button>
      </div>
      <SkipLegal checked={skipLegal} onChange={onSkip} />
    </div>
  );
}

function SkipLegal({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <span>
        <span className="block font-semibold">{t("analysis.continueWithout")}</span>
        <span className="block text-muted-foreground">{t("analysis.continueWithoutHint")}</span>
      </span>
    </label>
  );
}

function SelectBar({ total, selected, onAll }: { total: number; selected: number; onAll: (on: boolean) => void }) {
  const { t } = useTranslation();
  const all = selected === total && total > 0;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-secondary/40 px-3 py-2">
      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <Checkbox
          checked={all ? true : selected > 0 ? "indeterminate" : false}
          onCheckedChange={(v) => onAll(v === true)}
          aria-label={t("common.selectAll")}
        />
        {t("common.selectAll")}
      </label>
      <span className="ms-auto text-sm font-medium tabular-nums">
        {t("checklist.selected", { n: formatNumber(selected), total: formatNumber(total) })}
      </span>
    </div>
  );
}

function CheckRow({
  id,
  checked,
  onChange,
  icon,
  title,
  meta,
  badge,
  clamp,
}: {
  id: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  icon: ReactNode;
  title: string;
  meta?: string;
  badge?: ReactNode;
  clamp?: boolean;
}) {
  return (
    <li>
      <label
        htmlFor={id}
        className={cn(
          "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-secondary/50",
          checked && "border-primary/40 bg-primary/[0.04]",
        )}
      >
        <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
        <span className="mt-0.5 shrink-0">{icon}</span>
        <span className="min-w-0 flex-1">
          <span dir="auto" className={cn("block text-sm font-medium", clamp && "line-clamp-2 whitespace-pre-wrap")}>
            {title}
          </span>
          {meta && <span className="mt-0.5 block text-xs text-muted-foreground">{meta}</span>}
        </span>
        {badge}
      </label>
    </li>
  );
}
