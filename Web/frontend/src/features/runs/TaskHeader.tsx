import {
  BookOpenText,
  CalendarClock,
  MessageCircleQuestion,
  Plus,
  Scale,
  ScrollText,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CaseRow } from "@/lib/types";
import { FileChecklist, type ChecklistTask } from "./FileChecklist";
import { RunStatusCard } from "./RunStatusCard";
import { useTaskRuns } from "./useCaseRuns";

/** Locale namespace of each task's tab (retrieval lives in the Legal tab). */
export const taskNs = (task: ChecklistTask) => (task === "retrieval" ? "legal" : task);

const TASK_ICON: Record<ChecklistTask, LucideIcon> = {
  summary: ScrollText,
  timeline: CalendarClock,
  retrieval: Scale,
  analysis: BookOpenText,
  ask: MessageCircleQuestion,
};

/** Why a new run cannot start right now, or null. */
export function useStartBlocked(caseRow: CaseRow, task: ChecklistTask) {
  const { t } = useTranslation();
  const { active } = useTaskRuns(caseRow.id, task);
  if (caseRow.status === "archived") return t("errors.case_archived");
  if (active) return t("errors.run_active");
  return null;
}

function StartButton({
  label,
  icon,
  blocked,
  onClick,
  variant = "default",
  size = "default",
}: {
  label: string;
  icon: ReactNode;
  blocked: string | null;
  onClick: () => void;
  variant?: "default" | "outline";
  size?: "default" | "lg";
}) {
  const button = (
    <Button onClick={onClick} disabled={!!blocked} variant={variant} size={size}>
      {icon}
      {label}
    </Button>
  );
  if (!blocked) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0}>{button}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-start">{blocked}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Title row of an AI tab: the new-version button (opens the S-05 checklist) once a result
 * exists, and the live card of the task's newest run. The tab owns the checklist's open
 * state so its empty state can open it too.
 */
export function TaskHeader({
  caseRow,
  task,
  hasResult,
  checklistOpen,
  onChecklistOpenChange,
  customStart,
  regenerateLabel,
  children,
}: {
  caseRow: CaseRow;
  task: ChecklistTask;
  hasResult: boolean;
  checklistOpen: boolean;
  onChecklistOpenChange: (open: boolean) => void;
  /** The tab renders its own start dialog (Legal, Analysis) instead of the plain checklist. */
  customStart?: boolean;
  regenerateLabel?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { latest } = useTaskRuns(caseRow.id, task);
  const blocked = useStartBlocked(caseRow, task);
  const ns = taskNs(task);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl font-bold">{t(`${ns}.title`)}</h2>
          <p className="max-w-prose text-sm text-muted-foreground">{t(`${ns}.subtitle`)}</p>
        </div>
        {hasResult && (
          <div className="flex flex-wrap items-center gap-2">
            {children}
            <StartButton
              label={regenerateLabel ?? t(`${ns}.regenerate`)}
              icon={<Plus className="size-4" aria-hidden />}
              blocked={blocked}
              onClick={() => onChecklistOpenChange(true)}
              variant="outline"
            />
          </div>
        )}
      </div>

      {latest && <RunStatusCard run={latest} />}

      {!customStart && (
        <FileChecklist caseId={caseRow.id} task={task} open={checklistOpen} onOpenChange={onChecklistOpenChange} />
      )}
    </div>
  );
}

/** Shown before the first result: one clear call to action. */
export function TaskEmptyState({
  caseRow,
  task,
  onStart,
}: {
  caseRow: CaseRow;
  task: ChecklistTask;
  onStart: () => void;
}) {
  const { t } = useTranslation();
  const { active } = useTaskRuns(caseRow.id, task);
  const blocked = useStartBlocked(caseRow, task);
  const Icon = TASK_ICON[task];
  const ns = taskNs(task);

  if (active) {
    // The run card above already says what is happening; hint at what will appear here.
    return (
      <div aria-hidden className="space-y-3 rounded-2xl border border-dashed p-6">
        <div className="h-4 w-1/3 animate-pulse rounded bg-secondary" />
        <div className="h-3 w-full animate-pulse rounded bg-secondary/70" />
        <div className="h-3 w-5/6 animate-pulse rounded bg-secondary/70" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-secondary/70" />
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card px-6 py-12 text-center sm:py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-primary/[0.06] to-transparent"
      />
      <div className="relative mx-auto flex max-w-md flex-col items-center gap-4">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Icon className="size-7" aria-hidden />
        </span>
        <h3 className="text-lg font-bold">{t(`${ns}.emptyTitle`)}</h3>
        <p className="text-muted-foreground">{t(`${ns}.emptyBody`)}</p>
        <StartButton
          label={t(`${ns}.generate`)}
          icon={<Sparkles className="size-4" aria-hidden />}
          blocked={blocked}
          onClick={onStart}
          size="lg"
        />
      </div>
    </div>
  );
}
