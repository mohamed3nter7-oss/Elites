import { CalendarClock, CheckCircle2, CirclePlay, Loader2, PauseCircle, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText } from "@/lib/api";
import { formatCalendarDate, formatNumber } from "@/lib/format";
import { CASE_STAGES, type CaseRow, type CaseStage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUpdateCase } from "./useCases";

/** One look per stage, used on cards, the case header, the dashboard and filters. */
export const STAGE_STYLE: Record<CaseStage, { icon: LucideIcon; chip: string; dot: string; bar: string }> = {
  active: {
    icon: CirclePlay,
    chip: "bg-status-processing/10 text-status-processing ring-status-processing/20",
    dot: "bg-status-processing",
    bar: "bg-status-processing",
  },
  deferred: {
    icon: PauseCircle,
    chip: "bg-status-review/12 text-warn-ink ring-status-review/25",
    dot: "bg-status-review",
    bar: "bg-status-review",
  },
  finished: {
    icon: CheckCircle2,
    chip: "bg-status-ready/10 text-status-ready ring-status-ready/20",
    dot: "bg-status-ready",
    bar: "bg-status-ready",
  },
};

export function StageBadge({ stage, className }: { stage: CaseStage; className?: string }) {
  const { t } = useTranslation();
  const { icon: Icon, chip } = STAGE_STYLE[stage];
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ring-1 ring-inset",
        chip,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {t(`stage.${stage}`)}
    </span>
  );
}

// ---- Hearing dates ------------------------------------------------------------------

/** Today as YYYY-MM-DD in the lawyer's own time zone. */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Whole days from today to a calendar date; negative when it has passed. */
export function daysUntil(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const [ty, tm, td] = todayIso().split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

/** "Today", "Tomorrow", "In 5 days" or "Date passed". */
export function useHearingWhen() {
  const { t } = useTranslation();
  return (iso: string) => {
    const n = daysUntil(iso);
    if (n < 0) return t("stage.passed");
    if (n === 0) return t("stage.today");
    if (n === 1) return t("stage.tomorrow");
    return t("stage.inDays", { count: n, n: formatNumber(n) });
  };
}

/** The next hearing with how far away it is; amber when close, red when the date passed. */
export function HearingChip({ date, className }: { date: string; className?: string }) {
  const when = useHearingWhen();
  const n = daysUntil(date);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        n < 0 ? "text-status-failed" : n <= 3 ? "text-warn-ink" : "text-muted-foreground",
        className,
      )}
    >
      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
      <span>{formatCalendarDate(date, "exact")}</span>
      <span aria-hidden>·</span>
      <span>{when(date)}</span>
    </span>
  );
}

// ---- Change stage ------------------------------------------------------------------

interface DialogProps {
  caseRow: Pick<CaseRow, "id" | "title" | "stage" | "next_hearing_date"> | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Moves a case between active, deferred and finished, with the next hearing date. */
export function StageDialog({ caseRow, open, onOpenChange }: DialogProps) {
  const { t } = useTranslation();
  const update = useUpdateCase();
  const [stage, setStage] = useState<CaseStage>("active");
  const [hearing, setHearing] = useState("");

  // Start from the saved values each time the dialog opens; a background refetch while it
  // is open must not wipe what the lawyer picked.
  const caseId = caseRow?.id;
  useEffect(() => {
    if (open && caseRow) {
      setStage(caseRow.stage);
      setHearing(caseRow.next_hearing_date ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, caseId]);

  const needsDate = stage !== "finished";
  const dirty = caseRow
    ? stage !== caseRow.stage || (needsDate ? hearing : "") !== (caseRow.next_hearing_date ?? "")
    : false;

  function save() {
    if (!caseRow) return;
    update.mutate(
      { id: caseRow.id, patch: { stage, next_hearing_date: needsDate && hearing ? hearing : null } },
      {
        onSuccess: () => {
          toast.success(t("stage.savedToast"));
          onOpenChange(false);
        },
        onError: (err) => toast.error(errorText(t, err)),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("stage.dialogTitle")}</DialogTitle>
          <DialogDescription className="line-clamp-2">{caseRow?.title}</DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label={t("stage.dialogTitle")} className="grid gap-2 sm:grid-cols-3">
          {CASE_STAGES.map((s) => {
            const { icon: Icon, chip } = STAGE_STYLE[s];
            const selected = stage === s;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setStage(s)}
                className={cn(
                  "flex flex-col items-start gap-2 rounded-xl border p-3 text-start transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected ? "border-primary/40 bg-accent/60 shadow-sm ring-1 ring-primary/30" : "hover:bg-secondary/60",
                )}
              >
                <span className={cn("flex size-8 items-center justify-center rounded-lg ring-1 ring-inset", chip)}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-sm font-semibold">{t(`stage.${s}`)}</span>
                <span className="text-xs leading-relaxed text-muted-foreground">{t(`stage.hint.${s}`)}</span>
              </button>
            );
          })}
        </div>

        {needsDate && (
          <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
            <Label htmlFor="next-hearing">{t("stage.hearingLabel")}</Label>
            <div className="flex gap-2">
              <Input
                id="next-hearing"
                type="date"
                value={hearing}
                onChange={(e) => setHearing(e.target.value)}
                className="h-10 flex-1"
              />
              {hearing && (
                <Button type="button" variant="ghost" size="icon" onClick={() => setHearing("")} aria-label={t("stage.clearDate")}>
                  <X className="size-4" aria-hidden />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {stage === "deferred" ? t("stage.hearingHintDeferred") : t("stage.hearingHint")}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={save} disabled={!dirty || update.isPending}>
            {update.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
