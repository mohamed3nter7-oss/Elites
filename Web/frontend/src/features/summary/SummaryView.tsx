import {
  Banknote,
  CalendarDays,
  FileStack,
  FileText,
  Gavel,
  Info,
  MapPin,
  ScrollText,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/lib/format";
import type { Citation, PartyRole, RunDocumentRef, SummaryClaim, SummarySection } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useOpenSource } from "@/features/review/citations";
import { EditableText } from "@/features/review/EditableText";
import { CitationChips, ReviewFlags } from "@/features/review/ReviewBits";

const MAIN_SECTIONS: { key: SummarySection; icon: LucideIcon }[] = [
  { key: "facts", icon: FileText },
  { key: "charges", icon: Gavel },
  { key: "dates", icon: CalendarDays },
  { key: "places", icon: MapPin },
  { key: "amounts", icon: Banknote },
  { key: "other", icon: Info },
];

const ROLE_STYLE: Record<PartyRole, string> = {
  accused: "bg-status-failed/10 text-status-failed",
  victim: "bg-status-processing/10 text-status-processing",
  witness: "bg-status-ready/10 text-status-ready",
  arresting_officer: "bg-primary/10 text-primary",
  prosecutor: "bg-brass/25 text-brass-ink",
  other: "bg-secondary text-muted-foreground",
};

export interface SummaryViewProps {
  overview: string | null;
  editedOverview: string | null;
  claims: SummaryClaim[];
  citations: Map<string, Citation[]>;
  documents: RunDocumentRef[] | undefined;
  readOnly: boolean;
  onSaveOverview: (text: string | null) => Promise<unknown>;
  onSaveClaim: (id: string, text: string | null) => Promise<unknown>;
}

/** S-06: overview, parties and roles, charges, key dates, places, amounts (UF-05 step 4). */
export function SummaryView({
  overview,
  editedOverview,
  claims,
  citations,
  documents,
  readOnly,
  onSaveOverview,
  onSaveClaim,
}: SummaryViewProps) {
  const { t } = useTranslation();
  const bySection = new Map<SummarySection, SummaryClaim[]>();
  for (const c of claims) {
    const list = bySection.get(c.section);
    if (list) list.push(c);
    else bySection.set(c.section, [c]);
  }
  const parties = bySection.get("parties") ?? [];
  const overviewClaims = bySection.get("overview") ?? [];

  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2 rounded-xl border border-brass/40 bg-brass/10 px-4 py-2.5 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-brass-ink" aria-hidden />
        {t("review.aiDraft")}
      </p>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          <Card icon={ScrollText} title={t("summary.overview")}>
            {overview ? (
              <div className="group">
                <EditableText
                  aiText={overview}
                  editedText={editedOverview}
                  readOnly={readOnly}
                  onSave={onSaveOverview}
                  label={t("summary.overview")}
                  textClassName="text-[15px]"
                />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("summary.noOverview")}</p>
            )}
            {overviewClaims.length > 0 && (
              <ClaimList claims={overviewClaims} citations={citations} readOnly={readOnly} onSave={onSaveClaim} />
            )}
          </Card>

          {MAIN_SECTIONS.map(({ key, icon }) => {
            const list = bySection.get(key);
            if (!list || list.length === 0) return null;
            return (
              <Card key={key} icon={icon} title={t(`summary.sections.${key}`)} count={list.length}>
                <ClaimList claims={list} citations={citations} readOnly={readOnly} onSave={onSaveClaim} />
              </Card>
            );
          })}
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-20">
          {parties.length > 0 && (
            <Card icon={Users} title={t("summary.sections.parties")} count={parties.length}>
              <ul className="-mx-2 divide-y">
                {parties.map((c) => (
                  <PartyItem
                    key={c.id}
                    claim={c}
                    citations={citations.get(c.id)}
                    readOnly={readOnly}
                    onSave={(text) => onSaveClaim(c.id, text)}
                  />
                ))}
              </ul>
            </Card>
          )}
          {documents && <FilesUsed documents={documents} />}
        </aside>
      </div>
    </div>
  );
}

function Card({
  icon: Icon,
  title,
  count,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5">
      <h3 className="mb-3 flex items-center gap-2 font-bold">
        <Icon className="size-[18px] text-primary" aria-hidden />
        {title}
        {count != null && (
          <span className="rounded-full bg-secondary px-2 py-px text-xs font-medium text-muted-foreground tabular-nums">
            {formatNumber(count)}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

function ClaimList({
  claims,
  citations,
  readOnly,
  onSave,
}: {
  claims: SummaryClaim[];
  citations: Map<string, Citation[]>;
  readOnly: boolean;
  onSave: (id: string, text: string | null) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  return (
    <ul className="-mx-2 space-y-1">
      {claims.map((c) => {
        const cites = citations.get(c.id);
        return (
          <li
            key={c.id}
            className={cn(
              "group rounded-xl px-2 py-2.5 transition-colors hover:bg-secondary/40",
              c.review_status === "rejected" && "opacity-60",
            )}
          >
            <EditableText
              aiText={c.claim_text}
              editedText={c.edited_text}
              readOnly={readOnly}
              onSave={(text) => onSave(c.id, text)}
              label={t(`summary.sections.${c.section}`)}
            />
            <ClaimFooter flags={c.review_flags} citations={cites} />
          </li>
        );
      })}
    </ul>
  );
}

function ClaimFooter({ flags, citations }: { flags: SummaryClaim["review_flags"]; citations: Citation[] | undefined }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <ReviewFlags flags={flags} citations={citations} />
      <CitationChips citations={citations} />
    </div>
  );
}

function PartyItem({
  claim,
  citations,
  readOnly,
  onSave,
}: {
  claim: SummaryClaim;
  citations: Citation[] | undefined;
  readOnly: boolean;
  onSave: (text: string | null) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const role = (claim.data.role as PartyRole | undefined) ?? "other";
  const name = typeof claim.data.name === "string" ? claim.data.name : null;
  return (
    <li className="group px-2 py-3">
      <div className="mb-1 flex items-center gap-2">
        {name && (
          <span className="min-w-0 truncate font-semibold" dir="auto">
            {name}
          </span>
        )}
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
            ROLE_STYLE[role] ?? ROLE_STYLE.other,
          )}
        >
          {t(`summary.roles.${role}`, { defaultValue: t("summary.roles.other") })}
        </span>
      </div>
      <EditableText
        aiText={claim.claim_text}
        editedText={claim.edited_text}
        readOnly={readOnly}
        onSave={onSave}
        label={name ?? t("summary.sections.parties")}
        textClassName="text-sm text-muted-foreground"
      />
      <ClaimFooter flags={claim.review_flags} citations={citations} />
    </li>
  );
}

function FilesUsed({ documents }: { documents: RunDocumentRef[] }) {
  const { t } = useTranslation();
  const open = useOpenSource();
  return (
    <Card icon={FileStack} title={t("summary.filesUsed", { n: formatNumber(documents.length) })}>
      <ul className="space-y-1">
        {documents.map((d) => (
          <li key={d.document_id}>
            <button
              type="button"
              onClick={() => open({ document_id: d.document_id, page_number: 1 })}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-secondary/60"
            >
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate" title={d.file_name}>
                {d.file_name}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
