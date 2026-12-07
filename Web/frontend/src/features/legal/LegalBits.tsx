import { BookMarked, Gavel, ScrollText, type LucideIcon } from "lucide-react";
import type { TFunction } from "i18next";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { formatCalendarDate, formatNumber, localizeDigits as d } from "@/lib/format";
import { effectiveLegalStatus, type LegalSource, type LegalSourceType, type LegalStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<LegalStatus, string> = {
  in_force: "bg-status-ready/10 text-status-ready",
  not_yet_in_force: "bg-status-review/15 text-warn-ink",
  repealed: "bg-status-failed/10 text-status-failed",
  unknown: "bg-secondary text-muted-foreground",
};

export const TYPE_ICON: Record<LegalSourceType, LucideIcon> = {
  legislation: ScrollText,
  case_law: Gavel,
  doctrine: BookMarked,
};

/** Status on today's date (FR-G3): a law whose start date has passed is in force, etc. */
export function LegalStatusBadge({
  source,
  className,
}: {
  source: Pick<LegalSource, "status" | "effective_from" | "effective_to">;
  className?: string;
}) {
  const { t } = useTranslation();
  const status = effectiveLegalStatus(source);
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full px-2 text-[11px] font-semibold",
        STATUS_TONE[status],
        className,
      )}
    >
      {t(`legal.status.${status}`)}
    </span>
  );
}

/** "Article 37 · Law No. 182 of 1960" / "Appeal No. 1234 · Judicial year 85". */
export function legalReference(t: TFunction, s: LegalSource): string {
  const parts: string[] = [];
  if (s.source_type === "case_law") {
    if (s.ruling_number) parts.push(t("legal.ruling", { n: d(s.ruling_number) }));
    if (s.judicial_year) parts.push(t("legal.judicialYear", { n: d(s.judicial_year) }));
    if (s.ruling_date) parts.push(formatCalendarDate(s.ruling_date, "exact"));
  } else {
    if (s.article_number) parts.push(t("legal.article", { n: d(s.article_number) }));
    if (s.law_number && s.law_year) parts.push(t("legal.lawRef", { n: d(s.law_number), year: d(s.law_year) }));
  }
  return parts.join(" · ");
}

/** "In force from 1 October 2026 until …" when the library gives dates. */
export function effectiveRange(t: TFunction, s: Pick<LegalSource, "effective_from" | "effective_to">): string | null {
  const parts: string[] = [];
  if (s.effective_from) parts.push(t("legal.effectiveFrom", { date: formatCalendarDate(s.effective_from, "exact") }));
  if (s.effective_to) parts.push(t("legal.effectiveTo", { date: formatCalendarDate(s.effective_to, "exact") }));
  return parts.length ? parts.join(" ") : null;
}

export function pageLabel(t: TFunction, page: number | null) {
  return page ? t("legal.page", { n: formatNumber(page) }) : null;
}

/** Opens the S-09 source card for a library record (?legal=). */
export function useOpenLegal() {
  const [, setParams] = useSearchParams();
  return useCallback(
    (legalSourceId: string) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("legal", legalSourceId);
          return next;
        },
        { preventScrollReset: true },
      ),
    [setParams],
  );
}
