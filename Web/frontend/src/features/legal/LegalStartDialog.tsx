import { ArrowLeft, ArrowRight, FileStack, Loader2, ScrollText, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useSummaryVersions } from "@/features/summary/useSummary";
import {
  FileSelectList,
  useFileSelection,
  useIdempotencyKey,
  useStartRunHandlers,
} from "@/features/runs/FileChecklist";
import { useStartRun, useTaskRuns } from "@/features/runs/useCaseRuns";

type Mode = "summary" | "files";

/**
 * Start of a legal retrieval (S-10, UF-08): from a summary version (fastest; no files
 * needed) or from files the lawyer ticks. Nothing is accepted without the lawyer.
 */
export function LegalStartDialog({
  caseId,
  open,
  onOpenChange,
}: {
  caseId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const { succeeded } = useTaskRuns(caseId, "summary");
  const { versions, isLoading } = useSummaryVersions(
    caseId,
    succeeded.map((r) => r.id),
  );
  const [mode, setMode] = useState<Mode>("summary");
  const [step, setStep] = useState<"source" | "files">("source");
  const [summaryId, setSummaryId] = useState<string | null>(null);

  const sel = useFileSelection(caseId, "retrieval", open && step === "files");
  const idem = useIdempotencyKey(open);
  const startRun = useStartRun();
  const handlers = useStartRunHandlers(() => onOpenChange(false), idem.renew, () => void sel.refetchDocs());

  useEffect(() => {
    if (!open) return;
    setStep("source");
    setSummaryId(null);
  }, [open]);
  // Without a summary the only way is from files.
  useEffect(() => {
    if (open && !isLoading) setMode(versions.length > 0 ? "summary" : "files");
  }, [open, isLoading, versions.length]);

  const chosenSummary = versions.find((v) => v.id === summaryId) ?? versions[0];
  const busy = startRun.isPending;
  const Back = i18n.language === "ar" ? ArrowRight : ArrowLeft;
  const Next = i18n.language === "ar" ? ArrowLeft : ArrowRight;

  function start() {
    if (mode === "summary" && chosenSummary) {
      startRun.mutate(
        {
          case_id: caseId,
          task_type: "retrieval",
          document_ids: [],
          params: { summary_id: chosenSummary.id },
          idempotency_key: idem.key,
        },
        handlers,
      );
    } else {
      startRun.mutate(
        { case_id: caseId, task_type: "retrieval", document_ids: [...sel.selected], idempotency_key: idem.key },
        handlers,
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="space-y-2 border-b p-5 text-start sm:p-6">
          <DialogTitle className="text-xl">
            {step === "source" ? t("legal.startTitle") : t("checklist.title.retrieval")}
          </DialogTitle>
          <DialogDescription>{step === "source" ? t("legal.startBody") : t("checklist.description")}</DialogDescription>
        </DialogHeader>

        {step === "source" ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 sm:p-6" role="radiogroup" aria-label={t("legal.startTitle")}>
            <ModeCard
              selected={mode === "summary"}
              disabled={!isLoading && versions.length === 0}
              onSelect={() => setMode("summary")}
              icon={ScrollText}
              title={t("legal.fromSummary")}
              hint={versions.length === 0 && !isLoading ? t("legal.noSummary") : t("legal.fromSummaryHint")}
            >
              {mode === "summary" && versions.length > 0 && chosenSummary && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">{t("legal.summaryVersion")}</span>
                  <Select value={chosenSummary.id} onValueChange={setSummaryId}>
                    <SelectTrigger className="min-w-56 bg-card" aria-label={t("legal.summaryVersion")}>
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
                </div>
              )}
            </ModeCard>
            <ModeCard
              selected={mode === "files"}
              onSelect={() => setMode("files")}
              icon={FileStack}
              title={t("legal.fromFiles")}
              hint={t("legal.fromFilesHint")}
            />
          </div>
        ) : (
          <FileSelectList
            caseId={caseId}
            docs={sel.docs}
            loading={sel.loading}
            selected={sel.selected}
            onSelectedChange={sel.setSelected}
            newIds={sel.newIds}
            prefilled={sel.prefilled}
            onNavigateAway={() => onOpenChange(false)}
            scroll
          />
        )}

        <DialogFooter className="flex-row items-center gap-2 border-t p-4 sm:justify-between sm:px-6">
          {step === "files" ? (
            <Button variant="ghost" onClick={() => setStep("source")} disabled={busy}>
              <Back className="size-4" aria-hidden />
              {t("legal.back")}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            {step === "source" && mode === "files" ? (
              <Button onClick={() => setStep("files")} className="min-w-36">
                {t("legal.nextFiles")}
                <Next className="size-4" aria-hidden />
              </Button>
            ) : (
              <Button
                onClick={start}
                disabled={busy || (mode === "summary" ? !chosenSummary : sel.selected.size === 0)}
                className="min-w-36"
              >
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Search className="size-4" aria-hidden />}
                {busy ? t("checklist.starting") : t("legal.start")}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ModeCard({
  selected,
  disabled,
  onSelect,
  icon: Icon,
  title,
  hint,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: typeof ScrollText;
  title: string;
  hint: string;
  children?: React.ReactNode;
}) {
  const on = selected && !disabled;
  return (
    <div
      className={cn(
        "rounded-xl border transition-colors",
        disabled ? "bg-muted/40 opacity-70" : "hover:bg-secondary/40",
        on && "border-primary/50 bg-primary/[0.04] ring-1 ring-primary/30 hover:bg-primary/[0.04]",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={on}
        disabled={disabled}
        onClick={onSelect}
        className="flex w-full items-start gap-3 rounded-xl p-4 text-start focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed"
      >
        <span
          aria-hidden
          className={cn(
            "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2",
            on ? "border-primary" : "border-muted-foreground/40",
          )}
        >
          {on && <span className="size-2.5 rounded-full bg-primary" />}
        </span>
        <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted-foreground">{hint}</span>
        </span>
      </button>
      {children && <div className="-mt-1 px-4 ps-16 pb-4">{children}</div>}
    </div>
  );
}
