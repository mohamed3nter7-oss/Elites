import { useQuery } from "@tanstack/react-query";
import { Archive, FileText, Loader2, NotebookPen, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { CaseDocument, CaseNote, CaseRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { documentsQuery } from "@/features/files/useCaseDocuments";
import { useOpenSource } from "@/features/review/citations";
import { useWorkspace } from "@/features/workspace/CaseWorkspace";
import { useAddNote, useEditNote, useNotes, useSetNoteDeleted } from "./useNotes";

const MAX_BODY = 5000;
const NO_FILE = "__none";
const LONG_NOTE = 420;

/** S-13 Notes tab (FR-H1). */
export function NotesTab() {
  const { caseRow } = useWorkspace();
  return <NotesPanel caseRow={caseRow} />;
}

export function NotesPanel({ caseRow }: { caseRow: Pick<CaseRow, "id" | "status"> }) {
  const { t } = useTranslation();
  const caseId = caseRow.id;
  const readOnly = caseRow.status === "archived";
  const notes = useNotes(caseId);
  const docs = useQuery(documentsQuery(caseId));
  const [query, setQuery] = useState("");

  const docName = useMemo(() => new Map((docs.data ?? []).map((d) => [d.id, d.file_name])), [docs.data]);
  const list = notes.data ?? [];
  const q = query.trim().toLowerCase();
  const shown = q
    ? list.filter((n) => n.body.toLowerCase().includes(q) || (n.document_id && docName.get(n.document_id)?.toLowerCase().includes(q)))
    : list;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-bold">{t("notes.title")}</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("notes.subtitle")}</p>
      </div>

      {readOnly ? (
        <Alert>
          <Archive className="size-4" aria-hidden />
          <AlertDescription>{t("notes.readOnly")}</AlertDescription>
        </Alert>
      ) : (
        <NoteComposer caseId={caseId} docs={docs.data} />
      )}

      {notes.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card/60 p-10 text-center">
          <NotebookPen className="size-9 text-muted-foreground" aria-hidden />
          <p className="font-semibold">{t("notes.empty")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("notes.emptyHint")}</p>
        </div>
      ) : (
        <section aria-labelledby="notes-list" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="notes-list" className="font-semibold">
              {t("notes.count", { n: formatNumber(list.length) })}
            </h3>
            {list.length > 3 && (
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("notes.search")}
                  aria-label={t("notes.search")}
                  className="bg-card ps-9"
                />
              </div>
            )}
          </div>
          {shown.length === 0 ? (
            <p className="rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground">{t("notes.noMatch")}</p>
          ) : (
            <ul className="space-y-3">
              {shown.map((note) => (
                <NoteCard
                  key={note.id}
                  caseId={caseId}
                  note={note}
                  fileName={note.document_id ? docName.get(note.document_id) : undefined}
                  readOnly={readOnly}
                />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function NoteComposer({ caseId, docs }: { caseId: string; docs: CaseDocument[] | undefined }) {
  const { t } = useTranslation();
  const add = useAddNote(caseId);
  const [body, setBody] = useState("");
  const [fileId, setFileId] = useState(NO_FILE);
  const trimmed = body.trim();

  function submit() {
    if (!trimmed || add.isPending) return;
    add.mutate(
      { body: trimmed, document_id: fileId === NO_FILE ? null : fileId },
      {
        onSuccess: () => {
          setBody("");
          setFileId(NO_FILE);
          toast.success(t("notes.addedToast"));
        },
        onError: (err) => toast.error(errorText(t, err, "note_failed")),
      },
    );
  }

  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-4 shadow-xs sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="new-note" className="sr-only">
        {t("notes.label")}
      </label>
      <Textarea
        id="new-note"
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, MAX_BODY))}
        placeholder={t("notes.placeholder")}
        dir="auto"
        rows={3}
        className="min-h-24 resize-y text-base leading-relaxed"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Select value={fileId} onValueChange={setFileId}>
          <SelectTrigger className="w-full sm:w-72" aria-label={t("notes.linkFile")}>
            <FileText className="size-4 text-muted-foreground" aria-hidden />
            <SelectValue placeholder={t("notes.linkFile")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_FILE}>{t("notes.noFile")}</SelectItem>
            {(docs ?? []).map((d) => (
              <SelectItem key={d.id} value={d.id}>
                <span className="max-w-64 truncate">{d.file_name}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="hidden text-xs text-muted-foreground sm:inline">{t("notes.shortcut")}</span>
        <Button type="submit" className="ms-auto min-w-36" disabled={!trimmed || add.isPending}>
          {add.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
          {t("notes.add")}
        </Button>
      </div>
    </form>
  );
}

function NoteCard({
  caseId,
  note,
  fileName,
  readOnly,
}: {
  caseId: string;
  note: CaseNote;
  fileName: string | undefined;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const edit = useEditNote(caseId);
  const setDeleted = useSetNoteDeleted(caseId);
  const openSource = useOpenSource();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note.body);
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const highlighted = params.get("note") === note.id;

  // Opened from a citation chip (?note=): bring the note into view, then drop the param.
  useEffect(() => {
    if (!highlighted) return;
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("note");
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [highlighted, setParams]);

  const edited = new Date(note.updated_at).getTime() - new Date(note.created_at).getTime() > 60_000;
  const long = note.body.length > LONG_NOTE;
  const shownBody = long && !expanded ? `${note.body.slice(0, LONG_NOTE).trimEnd()}…` : note.body;
  const draftTrimmed = draft.trim();

  function save() {
    if (!draftTrimmed) return;
    if (draftTrimmed === note.body) {
      setEditing(false);
      return;
    }
    edit.mutate(
      { id: note.id, body: draftTrimmed },
      {
        onSuccess: () => {
          setEditing(false);
          toast.success(t("notes.savedToast"));
        },
        onError: (err) => toast.error(errorText(t, err, "note_failed")),
      },
    );
  }

  function remove() {
    setDeleted.mutate(
      { id: note.id, deleted: true },
      {
        onSuccess: () =>
          toast(t("notes.deletedToast"), {
            description: t("notes.deleteBody"),
            action: {
              label: t("common.undo"),
              onClick: () =>
                setDeleted.mutate(
                  { id: note.id, deleted: false },
                  {
                    onSuccess: () => toast.success(t("notes.restoredToast")),
                    onError: (err) => toast.error(errorText(t, err, "note_failed")),
                  },
                ),
            },
          }),
        onError: (err) => toast.error(errorText(t, err, "note_failed")),
      },
    );
  }

  return (
    <li
      ref={ref}
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-xs transition-shadow sm:p-5",
        highlighted && "ring-2 ring-brass ring-offset-2 ring-offset-background",
      )}
    >
      {editing ? (
        <div className="space-y-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_BODY))}
            aria-label={t("notes.edit")}
            dir="auto"
            autoFocus
            rows={Math.min(12, Math.max(3, Math.ceil(draft.length / 70)))}
            className="text-base leading-relaxed"
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(false);
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
            }}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={save} disabled={!draftTrimmed || edit.isPending}>
              {edit.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {t("common.save")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={edit.isPending}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p dir="auto" className="text-base leading-relaxed break-words whitespace-pre-wrap">
            {shownBody}
          </p>
          {long && (
            <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setExpanded((v) => !v)}>
              {expanded ? t("common.showLess") : t("common.showMore")}
            </Button>
          )}
        </>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
        <time dateTime={note.created_at}>{formatDateTime(note.created_at)}</time>
        {edited && <span>· {t("notes.editedAt", { date: formatDateTime(note.updated_at) })}</span>}
        {note.document_id && fileName && (
          <button
            type="button"
            onClick={() => openSource({ document_id: note.document_id, page_number: 1 })}
            className="inline-flex h-7 max-w-72 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/[0.05] px-2.5 font-medium text-primary hover:bg-primary/10 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <FileText className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{t("notes.onFile", { file: fileName })}</span>
          </button>
        )}
        {!readOnly && !editing && (
          <span className="ms-auto flex gap-1">
            <IconAction
              label={t("notes.edit")}
              onClick={() => {
                setDraft(note.body);
                setEditing(true);
              }}
            >
              <Pencil className="size-4" aria-hidden />
            </IconAction>
            <IconAction label={t("common.delete")} onClick={remove} disabled={setDeleted.isPending} danger>
              <Trash2 className="size-4" aria-hidden />
            </IconAction>
          </span>
        )}
      </div>
    </li>
  );
}

function IconAction({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("size-8", danger && "hover:bg-status-failed/10 hover:text-status-failed")}
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
