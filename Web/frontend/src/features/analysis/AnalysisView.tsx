import { FileText, Lightbulb, Quote, Scale, ShieldAlert, StickyNote } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { AnalysisBasis, AnalysisItem, AnalysisSection, Citation, LegalSource, RunDocumentRef } from "@/lib/types";
import { cn } from "@/lib/utils";
import { legalReference, useOpenLegal } from "@/features/legal/LegalBits";
import { CitationChips, ReviewFlags } from "@/features/review/ReviewBits";
import { useOpenSource } from "@/features/review/citations";

export const SECTIONS: AnalysisSection[] = [
  "facts_summary",
  "parties",
  "charges",
  "contradictions",
  "defense_points",
  "missing_evidence",
  "follow_up_questions",
];

export interface AnalysisInputs {
  createdAt: string;
  documents: RunDocumentRef[] | undefined;
  legal: LegalSource[] | undefined;
  legalCount: number;
  noteCount: number;
  skipLegal: boolean;
}

/** S-11 result: seven sections, each item labelled explicit or inference, with its sources. */
export function AnalysisView({
  items,
  citations,
  inputs,
}: {
  items: AnalysisItem[];
  citations: Map<string, Citation[]>;
  inputs: AnalysisInputs;
}) {
  const { t } = useTranslation();
  const bySection = new Map<AnalysisSection, AnalysisItem[]>();
  for (const s of SECTIONS) bySection.set(s, []);
  for (const item of items) bySection.get(item.section)?.push(item);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 space-y-5">
        <p className="flex items-start gap-2.5 rounded-xl border border-status-review/40 bg-status-review/10 px-4 py-3 text-sm font-medium">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn-ink" aria-hidden />
          {t("analysis.disclaimer")}
        </p>

        {SECTIONS.map((section) => {
          const list = bySection.get(section) ?? [];
          const defense = section === "defense_points";
          return (
            <section
              key={section}
              id={`analysis-${section}`}
              aria-labelledby={`analysis-${section}-title`}
              className={cn(
                "scroll-mt-20 rounded-2xl border bg-card p-4 shadow-xs sm:p-5",
                defense && "border-brass/50",
              )}
            >
              <h3 id={`analysis-${section}-title`} className="mb-3 flex items-center gap-2 text-base font-bold">
                {t(`analysis.sections.${section}`)}
                <span className="rounded-full bg-secondary px-2 py-px text-xs font-semibold text-muted-foreground tabular-nums">
                  {formatNumber(list.length)}
                </span>
              </h3>
              {defense && list.length > 0 && (
                <p className="mb-3 rounded-lg bg-brass/10 px-3 py-2 text-xs font-medium">{t("analysis.disclaimer")}</p>
              )}
              {list.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("analysis.sectionEmpty")}</p>
              ) : (
                <ol className="space-y-3">
                  {list.map((item) => (
                    <AnalysisItemRow key={item.id} item={item} citations={citations.get(item.id)} />
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-4">
        <nav aria-label={t("analysis.contents")} className="rounded-2xl border bg-card p-4 shadow-xs">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">{t("analysis.contents")}</p>
          <ul className="space-y-0.5">
            {SECTIONS.map((s) => (
              <li key={s}>
                <a
                  href={`#analysis-${s}`}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-secondary"
                >
                  <span className="truncate">{t(`analysis.sections.${s}`)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatNumber(bySection.get(s)?.length ?? 0)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <UsedInputs inputs={inputs} />
      </aside>
    </div>
  );
}

function AnalysisItemRow({ item, citations }: { item: AnalysisItem; citations: Citation[] | undefined }) {
  return (
    <li className="space-y-2 rounded-xl border bg-background/60 p-3">
      <div className="flex items-start gap-2">
        <BasisBadge basis={item.basis} />
        <p dir="auto" className="min-w-0 flex-1 leading-relaxed whitespace-pre-wrap">
          {item.text}
        </p>
      </div>
      <ReviewFlags flags={item.review_flags} citations={citations} />
      <CitationChips citations={citations} />
    </li>
  );
}

function BasisBadge({ basis }: { basis: AnalysisBasis }) {
  const { t } = useTranslation();
  const Icon = basis === "explicit" ? Quote : Lightbulb;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            "mt-0.5 inline-flex h-6 shrink-0 cursor-default items-center gap-1 rounded-full px-2 text-[11px] font-semibold",
            basis === "explicit" ? "bg-primary/10 text-primary" : "bg-violet-soft text-violet-ink",
          )}
        >
          <Icon className="size-3" aria-hidden />
          {t(`analysis.basis.${basis}`)}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-60 text-start">{t(`analysis.basisHelp.${basis}`)}</TooltipContent>
    </Tooltip>
  );
}

/** What this analysis read: the exact files, legal sources and notes (FR-I1). */
function UsedInputs({ inputs }: { inputs: AnalysisInputs }) {
  const { t } = useTranslation();
  const openSource = useOpenSource();
  const openLegal = useOpenLegal();
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-xs">
      <div>
        <h3 className="text-sm font-semibold">{t("analysis.usedInputs")}</h3>
        <p className="text-xs text-muted-foreground">{formatDateTime(inputs.createdAt)}</p>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-muted-foreground">
          {t("history.files", { n: formatNumber(inputs.documents?.length ?? 0) })}
        </p>
        <ul className="space-y-1">
          {(inputs.documents ?? []).map((d) => (
            <li key={d.document_id}>
              <button
                type="button"
                onClick={() => openSource({ document_id: d.document_id, page_number: 1 })}
                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start text-sm hover:bg-secondary"
              >
                <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{d.file_name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-muted-foreground">
          {inputs.skipLegal ? t("analysis.withoutLegal") : t("analysis.usedLegal", { n: formatNumber(inputs.legalCount) })}
        </p>
        {!inputs.skipLegal && (
          <ul className="space-y-1">
            {(inputs.legal ?? []).map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => openLegal(s.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start text-sm hover:bg-secondary"
                >
                  <Scale className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{legalReference(t, s) || s.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <StickyNote className="size-3.5" aria-hidden />
        {t("analysis.usedNotes", { n: formatNumber(inputs.noteCount) })}
      </p>
    </section>
  );
}
