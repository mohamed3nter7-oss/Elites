import type { TFunction } from "i18next";
import { formatDateRange, formatNumber } from "@/lib/format";
import { SECTIONS as ANALYSIS_SECTIONS } from "@/features/analysis/AnalysisView";
import { legalReference } from "@/features/legal/LegalBits";
import type {
  AnalysisItem,
  CaseEvent,
  Citation,
  LegalSource,
  PartyRole,
  SummaryClaim,
  SummarySection,
} from "@/lib/types";

// FR-K1: a summary, timeline or analysis as plain text, where every reference keeps its
// file name and page, so a pasted copy can still be checked against the original.

type Refs = Map<string, Citation[]>;

const SUMMARY_ORDER: SummarySection[] = ["overview", "facts", "parties", "charges", "dates", "places", "amounts", "other"];

/** "[Arrest report.pdf · p. 4; Interrogation.pdf · p. 12]", or the Unsupported label. */
function refText(t: TFunction, list: Citation[] | undefined, legal?: Map<string, LegalSource>): string {
  if (!list || list.length === 0) return ` [${t("review.unsupported")}]`;
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const c of list) {
    let part: string;
    if (c.kind === "document") {
      part = t("review.citation", { file: c.file_name ?? "?", page: formatNumber(c.page_number ?? 1) });
    } else if (c.kind === "legal_source") {
      const src = c.legal_source_id ? legal?.get(c.legal_source_id) : undefined;
      part = src ? legalLabel(t, src) : t("review.legalSource");
    } else {
      part = t("review.note");
    }
    if (seen.has(part)) continue;
    seen.add(part);
    parts.push(part);
  }
  return ` [${parts.join(t("review.refSep"))}]`;
}

function legalLabel(t: TFunction, s: LegalSource): string {
  const ref = legalReference(t, s);
  return ref ? `${s.title} — ${ref}` : s.title;
}

function header(t: TFunction, title: string, caseTitle: string) {
  return [`${title} — ${caseTitle}`, t("review.aiDraft"), ""];
}

export function summaryText(
  t: TFunction,
  caseTitle: string,
  overview: string | null,
  claims: SummaryClaim[],
  refs: Refs,
): string {
  const lines = header(t, t("summary.title"), caseTitle);
  if (overview) lines.push(t("summary.overview"), overview, "");
  for (const section of SUMMARY_ORDER) {
    const list = claims
      .filter((c) => c.section === section && c.review_status !== "rejected")
      .sort((a, b) => a.ordinal - b.ordinal);
    if (list.length === 0) continue;
    if (!(section === "overview" && overview)) lines.push(t(`summary.sections.${section}`));
    for (const c of list) {
      let text = c.edited_text ?? c.claim_text;
      if (section === "parties") {
        const role = (c.data.role as PartyRole | undefined) ?? "other";
        const name = typeof c.data.name === "string" ? `${c.data.name} — ` : "";
        text = `${name}${t(`summary.roles.${role}`, { defaultValue: t("summary.roles.other") })}: ${text}`;
      }
      lines.push(`- ${text}${refText(t, refs.get(c.id))}`);
    }
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}

export function timelineText(t: TFunction, caseTitle: string, events: CaseEvent[], refs: Refs): string {
  const lines = header(t, t("timeline.title"), caseTitle);
  const kept = events.filter((e) => e.review_status !== "rejected");
  const dated = kept
    .filter((e) => e.date_start)
    .sort((a, b) => a.date_start!.localeCompare(b.date_start!));
  const undated = kept.filter((e) => !e.date_start);
  const line = (e: CaseEvent) => {
    const when = e.date_start ? formatDateRange(e.date_start, e.date_end, e.date_precision) : t("timeline.unknownDate");
    const type = t(`timeline.types.${e.event_type}`, { defaultValue: t("timeline.types.other") });
    const desc = e.description ? ` — ${e.description}` : "";
    return `- ${when} · ${type}: ${e.title}${desc}${refText(t, refs.get(e.id))}`;
  };
  for (const e of dated) lines.push(line(e));
  if (undated.length > 0) {
    lines.push("", t("timeline.unknownDate"));
    for (const e of undated) lines.push(line(e));
  }
  return lines.join("\n").trim() + "\n";
}

export function analysisText(
  t: TFunction,
  caseTitle: string,
  items: AnalysisItem[],
  refs: Refs,
  legal: LegalSource[] | undefined,
): string {
  const legalById = new Map((legal ?? []).map((s) => [s.id, s]));
  const lines = header(t, t("analysis.title"), caseTitle);
  for (const section of ANALYSIS_SECTIONS) {
    const list = items
      .filter((i) => i.section === section && i.review_status !== "rejected")
      .sort((a, b) => a.ordinal - b.ordinal);
    if (list.length === 0) continue;
    lines.push(t(`analysis.sections.${section}`));
    for (const i of list) {
      lines.push(`- (${t(`analysis.basis.${i.basis}`)}) ${i.text}${refText(t, refs.get(i.id), legalById)}`);
    }
    lines.push("");
  }
  lines.push(t("analysis.disclaimer"));
  return lines.join("\n").trim() + "\n";
}
