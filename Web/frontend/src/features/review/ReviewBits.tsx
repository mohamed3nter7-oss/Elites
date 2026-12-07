import {
  AlertTriangle,
  Ban,
  CalendarX2,
  CheckCircle2,
  FileText,
  Hand,
  Scale,
  ScanLine,
  ShieldAlert,
  StickyNote,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatNumber } from "@/lib/format";
import type { Citation, ReviewFlag, ReviewStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useOpenLegal } from "@/features/legal/LegalBits";
import { isUnsupported, sourceFlags, useOpenSource } from "./citations";

/**
 * Citation chips. A file chip opens the cited page in the source viewer (UF-07); a legal
 * chip opens the source card (S-09); a note chip goes to the note.
 */
export function CitationChips({ citations, className }: { citations: Citation[] | undefined; className?: string }) {
  const { t } = useTranslation();
  const open = useOpenSource();
  const openLegal = useOpenLegal();
  const { caseId } = useParams();
  if (!citations || citations.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {citations.map((c) => {
        if (c.kind === "document" && c.document_id) {
          // The extension adds nothing for the lawyer; the full name stays in the tooltip and viewer.
          const file = (c.file_name ?? "").replace(/\.(pdf|jpe?g|png)$/i, "");
          const page = formatNumber(c.page_number ?? 1);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => open(c)}
                aria-label={t("review.openSource", { file, page })}
                title={c.quoted_excerpt ?? undefined}
                className="inline-flex h-7 max-w-64 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/[0.05] px-2.5 text-xs font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary/10 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <FileText className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{t("review.citation", { file, page })}</span>
              </button>
            </li>
          );
        }
        const legal = c.kind === "legal_source";
        const Icon = legal ? Scale : StickyNote;
        const label = legal ? t("review.legalSource") : t("review.note");
        const chip =
          "inline-flex h-7 items-center gap-1.5 rounded-full border bg-secondary/60 px-2.5 text-xs font-medium text-foreground/80 transition-colors hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";
        if (legal && c.legal_source_id) {
          return (
            <li key={c.id}>
              <button type="button" className={chip} onClick={() => openLegal(c.legal_source_id!)} title={c.quoted_excerpt ?? undefined}>
                <Icon className="size-3.5" aria-hidden />
                {label}
              </button>
            </li>
          );
        }
        if (!legal && c.note_id && caseId) {
          return (
            <li key={c.id}>
              <Link className={chip} to={`/cases/${caseId}/notes?note=${c.note_id}`} title={c.quoted_excerpt ?? undefined}>
                <Icon className="size-3.5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        }
        return (
          <li key={c.id}>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border bg-secondary/60 px-2.5 text-xs font-medium text-muted-foreground">
              <Icon className="size-3.5" aria-hidden />
              {label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const FLAG_ICON: Record<ReviewFlag, LucideIcon> = {
  no_citation: ShieldAlert,
  invalid_citation: ShieldAlert,
  conflicting_date: CalendarX2,
  low_ocr_quality: ScanLine,
  handwritten_source: Hand,
  ambiguous_date: CalendarX2,
};

/** "Unsupported – needs review" plus the source-quality and date flags, each with its reason. */
export function ReviewFlags({
  flags,
  citations,
  className,
}: {
  flags: ReviewFlag[];
  citations: Citation[] | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  const unsupported = isUnsupported(flags, citations);
  const others = sourceFlags(flags);
  if (!unsupported && others.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {unsupported && (
        <FlagPill
          icon={ShieldAlert}
          label={t("review.unsupported")}
          help={t("review.unsupportedHelp")}
          tone="danger"
        />
      )}
      {others.map((f) => (
        <FlagPill key={f} icon={FLAG_ICON[f]} label={t(`review.flags.${f}`)} help={t(`review.flagHelp.${f}`)} />
      ))}
    </div>
  );
}

function FlagPill({
  icon: Icon,
  label,
  help,
  tone = "warn",
}: {
  icon: LucideIcon;
  label: string;
  help: string;
  tone?: "warn" | "danger";
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            "inline-flex h-6 cursor-default items-center gap-1 rounded-full px-2 text-[11px] font-semibold",
            tone === "danger"
              ? "bg-status-failed/10 text-status-failed"
              : "bg-status-review/15 text-warn-ink",
          )}
        >
          <Icon className="size-3" aria-hidden />
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-start">{help}</TooltipContent>
    </Tooltip>
  );
}

const STATUS_STYLE: Record<ReviewStatus, { icon: LucideIcon; className: string }> = {
  ai_extracted: { icon: FileText, className: "bg-secondary text-muted-foreground" },
  needs_review: { icon: AlertTriangle, className: "bg-status-review/15 text-warn-ink" },
  confirmed: { icon: CheckCircle2, className: "bg-status-ready/10 text-status-ready" },
  rejected: { icon: Ban, className: "bg-status-failed/10 text-status-failed" },
};

export function ReviewStatusBadge({ status, className }: { status: ReviewStatus; className?: string }) {
  const { t } = useTranslation();
  const { icon: Icon, className: tone } = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold",
        tone,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {t(`review.status.${status}`)}
    </span>
  );
}
