import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  FileStack,
  Loader2,
  MessageCircleQuestion,
  RotateCw,
  SearchX,
  SendHorizontal,
  StickyNote,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError, errorText } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { CaseNote, CaseRow, ChatMessage, Citation, RunDocumentRef, RunRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAcceptedSources } from "@/features/legal/useLegal";
import { useNotes } from "@/features/notes/useNotes";
import { CitationChips, ReviewFlags } from "@/features/review/ReviewBits";
import { runErrorText } from "@/features/runs/RunStatusCard";
import { FileSelectList, useFileSelection } from "@/features/runs/FileChecklist";
import { useRunAction, useStartRun, useTaskRuns } from "@/features/runs/useCaseRuns";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { messagesKey, useAnswerCitations, useAskRunFiles, useChatMessages } from "./useAsk";

const MAX_QUESTION = 2000;

/** S-12 Ask tab (UF-10). */
export function AskTab() {
  const { caseRow } = useWorkspace();
  return <AskPanel caseRow={caseRow} />;
}

interface Turn {
  question: ChatMessage;
  answer: ChatMessage | null;
  run: RunRow | null;
}

export function AskPanel({ caseRow }: { caseRow: CaseRow }) {
  const { t } = useTranslation();
  const caseId = caseRow.id;
  const readOnly = caseRow.status === "archived";
  const messages = useChatMessages(caseId);
  const { runs } = useTaskRuns(caseId, "ask");

  const turns = useMemo(() => {
    const runById = new Map(runs.map((r) => [r.id, r]));
    const answers = new Map<string, ChatMessage>();
    for (const m of messages.data ?? []) if (m.role === "assistant" && m.run_id) answers.set(m.run_id, m);
    return (messages.data ?? [])
      .filter((m) => m.role === "user")
      .map<Turn>((q) => ({
        question: q,
        answer: q.run_id ? (answers.get(q.run_id) ?? null) : null,
        run: q.run_id ? (runById.get(q.run_id) ?? null) : null,
      }));
  }, [messages.data, runs]);

  const answerIds = turns.flatMap((x) => (x.answer ? [x.answer.id] : []));
  const citations = useAnswerCitations(caseId, answerIds);
  const files = useAskRunFiles(
    caseId,
    turns.flatMap((x) => (x.question.run_id ? [x.question.run_id] : [])),
  );

  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const count = turns.length;
  const lastAnswered = turns.at(-1)?.answer?.id;
  useEffect(() => {
    if (count) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [count, lastAnswered]);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-bold">{t("ask.title")}</h2>
        <p className="max-w-prose text-sm text-muted-foreground">{t("ask.subtitle")}</p>
      </div>

      <div className="mx-auto max-w-4xl space-y-4">
        {messages.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="ms-auto h-14 w-2/3 rounded-2xl" />
            <Skeleton className="h-28 w-5/6 rounded-2xl" />
          </div>
        ) : turns.length === 0 ? (
          <AskEmpty onPick={readOnly ? undefined : setDraft} />
        ) : (
          <ol className="space-y-6" aria-label={t("ask.title")}>
            {turns.map((turn) => (
              <TurnView
                key={turn.question.id}
                turn={turn}
                citations={turn.answer ? citations.byOwner.get(turn.answer.id) : undefined}
                files={turn.question.run_id ? files.data?.get(turn.question.run_id) : undefined}
                readOnly={readOnly}
              />
            ))}
          </ol>
        )}
        <div ref={bottomRef} />

        {readOnly ? (
          <Alert>
            <Archive className="size-4" aria-hidden />
            <AlertDescription>{t("errors.case_archived")}</AlertDescription>
          </Alert>
        ) : (
          <Composer caseId={caseId} draft={draft} onDraftChange={setDraft} />
        )}
      </div>
    </div>
  );
}

function AskEmpty({ onPick }: { onPick?: (q: string) => void }) {
  const { t } = useTranslation();
  const examples = t("ask.examples", { returnObjects: true }) as string[];
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card px-6 py-10 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-primary/[0.06] to-transparent" />
      <div className="relative mx-auto flex max-w-lg flex-col items-center gap-3">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <MessageCircleQuestion className="size-7" aria-hidden />
        </span>
        <h3 className="text-lg font-bold">{t("ask.emptyTitle")}</h3>
        <p className="text-muted-foreground">{t("ask.emptyBody")}</p>
        {onPick && Array.isArray(examples) && (
          <ul className="mt-2 flex w-full flex-col gap-2">
            {examples.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  onClick={() => onPick(q)}
                  className="w-full rounded-xl border bg-background px-4 py-2.5 text-start text-sm transition-colors hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function TurnView({
  turn,
  citations,
  files,
  readOnly,
}: {
  turn: Turn;
  citations: Citation[] | undefined;
  files: RunDocumentRef[] | undefined;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const { question, answer, run } = turn;
  return (
    <li className="space-y-3">
      {/* The lawyer's question */}
      <div className="flex justify-end">
        <div className="max-w-[85%] space-y-1.5">
          <div className="rounded-2xl rounded-se-md bg-primary px-4 py-3 text-primary-foreground shadow-xs">
            <p dir="auto" className="leading-relaxed whitespace-pre-wrap">
              {question.content}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-x-2 text-xs text-muted-foreground">
            <UserRound className="size-3" aria-hidden />
            <span>{t("ask.you")}</span>
            <span>·</span>
            <time dateTime={question.created_at}>{formatDateTime(question.created_at)}</time>
            {files && files.length > 0 && (
              <>
                <span>·</span>
                <FilesUsed files={files} />
              </>
            )}
          </div>
        </div>
      </div>

      {/* The answer, or where it stands */}
      <div className="flex justify-start">
        <div className="w-full max-w-[92%]">
          {answer ? (
            <AnswerBubble answer={answer} citations={citations} />
          ) : run?.status === "failed" ? (
            <FailedBubble run={run} readOnly={readOnly} />
          ) : run?.status === "canceled" ? (
            <p className="rounded-2xl border border-dashed px-4 py-3 text-sm text-muted-foreground">{t("runs.canceledTitle")}</p>
          ) : (
            <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-ss-md border bg-card px-4 py-3 text-sm text-muted-foreground shadow-xs">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
              {run?.status === "queued" ? t("ask.queued") : t("ask.thinking")}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function AnswerBubble({ answer, citations }: { answer: ChatMessage; citations: Citation[] | undefined }) {
  const { t } = useTranslation();
  if (answer.not_found) {
    return (
      <div className="space-y-2 rounded-2xl rounded-ss-md border border-status-review/50 bg-status-review/10 px-4 py-3">
        <p className="flex items-center gap-2 font-semibold">
          <SearchX className="size-4 text-warn-ink" aria-hidden />
          {t("ask.notFound")}
        </p>
        <p className="text-sm text-muted-foreground">{t("ask.notFoundHint")}</p>
        {answer.content && answer.content.trim() !== t("ask.notFound") && (
          <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap">
            {answer.content}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2.5 rounded-2xl rounded-ss-md border bg-card px-4 py-3 shadow-xs">
      <p className="text-xs font-semibold text-primary">{t("ask.assistant")}</p>
      <p dir="auto" className="leading-relaxed whitespace-pre-wrap">
        {answer.content}
      </p>
      <ReviewFlags flags={answer.review_flags} citations={citations} />
      <CitationChips citations={citations} />
      <p className="text-[11px] text-muted-foreground">{t("review.aiDraft")}</p>
    </div>
  );
}

function FailedBubble({ run, readOnly }: { run: RunRow; readOnly: boolean }) {
  const { t } = useTranslation();
  const retry = useRunAction("retry");
  const [retried, setRetried] = useState<string | null>(null);
  const attemptKey = `${run.id}:${run.attempt}`;
  return (
    <div className="space-y-2 rounded-2xl rounded-ss-md border border-status-failed/30 bg-status-failed/[0.06] px-4 py-3">
      <p className="font-semibold text-status-failed">{t("ask.failed")}</p>
      <p className="text-sm text-muted-foreground" title={run.error_message ?? undefined}>
        {runErrorText(t, run)}
      </p>
      {!readOnly && (
        <Button
          size="sm"
          variant="outline"
          disabled={retry.isPending || retried === attemptKey}
          onClick={() =>
            retry.mutate(run, {
              onSuccess: () => {
                setRetried(attemptKey);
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
    </div>
  );
}

function FilesUsed({ files }: { files: RunDocumentRef[] }) {
  const { t } = useTranslation();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="cursor-default underline decoration-dotted underline-offset-2">
          {t("ask.usedFiles", { n: formatNumber(files.length) })}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 text-start">
        <ul className="space-y-0.5">
          {files.map((f) => (
            <li key={f.document_id} className="truncate">
              {f.file_name}
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The question box with what the AI may read: the files (pre-ticked from the last
 * question, never the new ones), optionally the accepted legal sources, and notes.
 */
function Composer({
  caseId,
  draft,
  onDraftChange,
}: {
  caseId: string;
  draft: string;
  onDraftChange: (v: string) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const sel = useFileSelection(caseId, "ask", true);
  const accepted = useAcceptedSources(caseId);
  const notes = useNotes(caseId);
  const startRun = useStartRun();
  const [includeLegal, setIncludeLegal] = useState(false);
  const [noteIds, setNoteIds] = useState<Set<string>>(new Set());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const keyRef = useRef(crypto.randomUUID());
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const acceptedIds = (accepted.data ?? []).map((s) => s.legal_source_id);
  const question = draft.trim();
  const noFiles = sel.selected.size === 0;
  const canSend = !!question && !noFiles && !startRun.isPending && !sel.loading;

  // Notes deleted elsewhere drop out of the selection.
  useEffect(() => {
    if (!notes.data) return;
    const ok = new Set(notes.data.map((n) => n.id));
    setNoteIds((cur) => {
      const next = new Set([...cur].filter((id) => ok.has(id)));
      return next.size === cur.size ? cur : next;
    });
  }, [notes.data]);

  useEffect(() => {
    if (draft) inputRef.current?.focus();
  }, [draft]);

  function send() {
    if (!canSend) {
      if (question && noFiles) setSettingsOpen(true);
      return;
    }
    startRun.mutate(
      {
        case_id: caseId,
        task_type: "ask",
        document_ids: [...sel.selected],
        note_ids: [...noteIds],
        legal_source_ids: includeLegal ? acceptedIds : [],
        params: { question },
        idempotency_key: keyRef.current,
      },
      {
        onSuccess: (res) => {
          keyRef.current = crypto.randomUUID();
          onDraftChange("");
          if (res.status === "failed") toast.warning(t("runs.startedFailedToast"));
          void qc.invalidateQueries({ queryKey: messagesKey(caseId) });
        },
        onError: (err) => {
          toast.error(errorText(t, err));
          if (err instanceof ApiError && err.code === "invalid_selection") void sel.refetchDocs();
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) keyRef.current = crypto.randomUUID();
        },
      },
    );
  }

  return (
    <div className="sticky bottom-3 z-10 rounded-2xl border bg-card/95 p-3 shadow-lg backdrop-blur sm:p-4">
      <label htmlFor="ask-question" className="sr-only">
        {t("ask.label")}
      </label>
      <Textarea
        id="ask-question"
        ref={inputRef}
        value={draft}
        onChange={(e) => onDraftChange(e.target.value.slice(0, MAX_QUESTION))}
        placeholder={t("ask.placeholder")}
        dir="auto"
        rows={2}
        className="max-h-48 min-h-14 resize-none border-0 bg-transparent px-1 text-base shadow-none focus-visible:ring-0"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-3">
        <Button
          variant={noFiles ? "default" : "outline"}
          size="sm"
          className={cn("rounded-full", noFiles && "bg-brass text-foreground hover:bg-brass/90")}
          onClick={() => setSettingsOpen(true)}
        >
          <FileStack className="size-4" aria-hidden />
          {noFiles ? t("ask.filesNone") : t("ask.files", { n: formatNumber(sel.selected.size) })}
        </Button>
        <Button variant="outline" size="sm" className="rounded-full" onClick={() => setSettingsOpen(true)}>
          <StickyNote className="size-4" aria-hidden />
          {t("ask.notes", { n: formatNumber(noteIds.size) })}
        </Button>
        {acceptedIds.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-sm">
            <Switch checked={includeLegal} onCheckedChange={setIncludeLegal} />
            {t("ask.includeLegal", { n: formatNumber(acceptedIds.length) })}
          </label>
        )}
        <span className="hidden text-xs text-muted-foreground md:inline">{noFiles ? t("ask.noFilesHint") : t("ask.hint")}</span>
        <Button onClick={send} disabled={!question || startRun.isPending} className="ms-auto min-w-28">
          {startRun.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <SendHorizontal className="size-4 rtl:rotate-180" aria-hidden />
          )}
          {t("ask.send")}
        </Button>
      </div>

      <AskSettingsDialog
        caseId={caseId}
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        sel={sel}
        notes={notes.data}
        noteIds={noteIds}
        onNoteIdsChange={setNoteIds}
      />
    </div>
  );
}

function AskSettingsDialog({
  caseId,
  open,
  onOpenChange,
  sel,
  notes,
  noteIds,
  onNoteIdsChange,
}: {
  caseId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  sel: ReturnType<typeof useFileSelection>;
  notes: CaseNote[] | undefined;
  noteIds: Set<string>;
  onNoteIdsChange: (next: Set<string>) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(46rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="space-y-2 border-b p-5 text-start sm:p-6">
          <DialogTitle className="text-xl">{t("ask.settingsTitle")}</DialogTitle>
          <DialogDescription>{t("ask.settingsBody")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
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
          {(notes ?? []).length > 0 && (
            <section className="space-y-3 border-t px-5 py-5 sm:px-6">
              <h3 className="flex items-center gap-2 font-semibold">
                <StickyNote className="size-4 text-muted-foreground" aria-hidden />
                {t("analysis.stepNotes")}
                <span className="text-xs font-normal text-muted-foreground">({t("analysis.optional")})</span>
              </h3>
              <p className="text-sm text-muted-foreground">{t("analysis.notesHint")}</p>
              <ul className="space-y-2">
                {notes!.map((n) => {
                  const id = `ask-note-${n.id}`;
                  const checked = noteIds.has(n.id);
                  return (
                    <li key={n.id}>
                      <label
                        htmlFor={id}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl border p-3 hover:bg-secondary/50",
                          checked && "border-primary/40 bg-primary/[0.04]",
                        )}
                      >
                        <Checkbox
                          id={id}
                          checked={checked}
                          className="mt-0.5"
                          onCheckedChange={(v) => {
                            const next = new Set(noteIds);
                            if (v === true) next.add(n.id);
                            else next.delete(n.id);
                            onNoteIdsChange(next);
                          }}
                        />
                        <span dir="auto" className="line-clamp-2 text-sm whitespace-pre-wrap">
                          {n.body}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
        <DialogFooter className="border-t p-4 sm:px-6">
          <Button onClick={() => onOpenChange(false)} className="min-w-32">
            {t("common.done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
