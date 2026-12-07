import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DocStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

// One colour and icon per state, used everywhere a file status appears (User Flow §7).
const STYLE: Record<DocStatus, { icon: typeof CheckCircle2; className: string; spin?: boolean }> = {
  pending: { icon: CircleDashed, className: "bg-status-pending/10 text-status-pending" },
  processing: { icon: Loader2, className: "bg-status-processing/10 text-status-processing", spin: true },
  ready: { icon: CheckCircle2, className: "bg-status-ready/10 text-status-ready" },
  needs_review: { icon: AlertTriangle, className: "bg-status-review/15 text-warn-ink" },
  failed: { icon: XCircle, className: "bg-status-failed/10 text-status-failed" },
};

export function DocStatusBadge({ status }: { status: DocStatus }) {
  const { t } = useTranslation();
  const { icon: Icon, className, spin } = STYLE[status];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex h-7 shrink-0 cursor-default items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold",
            className,
          )}
          tabIndex={0}
        >
          <Icon className={cn("size-3.5", spin && "animate-spin")} aria-hidden />
          {t(`files.status.${status}`)}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-start">{t(`files.statusHelp.${status}`)}</TooltipContent>
    </Tooltip>
  );
}
