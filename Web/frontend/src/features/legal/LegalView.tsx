import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Scale } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatNumber, formatPercent } from "@/lib/format";
import type { CandidateBucket, LegalCandidate } from "@/lib/types";
import { cn } from "@/lib/utils";
import { effectiveRange, legalReference, LegalStatusBadge, TYPE_ICON, useOpenLegal } from "./LegalBits";

const BUCKETS: CandidateBucket[] = ["main", "not_yet_in_force", "doctrine"];

/** FR-G4/FR-G5: candidates in three groups, each with the lawyer's own accept decision. */
export function LegalView({
  caseId,
  candidates,
  readOnly,
  onToggle,
}: {
  caseId: string;
  candidates: LegalCandidate[];
  readOnly: boolean;
  onToggle: (candidate: LegalCandidate, accepted: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const accepted = candidates.filter((c) => c.accepted === true).length;
  const Arrow = i18n.language === "ar" ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-5">
      <p className="flex items-start gap-2.5 rounded-xl border border-status-review/40 bg-status-review/10 px-4 py-3 text-sm font-medium">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn-ink" aria-hidden />
        {t("legal.banner")}
      </p>

      {candidates.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-card/60 p-8 text-center text-muted-foreground">
          {t("legal.noCandidates")}
        </p>
      ) : (
        <>
          <div className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-card/95 px-4 py-2.5 shadow-xs backdrop-blur">
            <CheckCircle2 className={cn("size-4", accepted ? "text-status-ready" : "text-muted-foreground")} aria-hidden />
            <span className="text-sm font-semibold tabular-nums" aria-live="polite">
              {t("legal.acceptedCount", { n: formatNumber(accepted) })}
            </span>
            {accepted > 0 && !readOnly && (
              <Button asChild size="sm" variant="outline" className="ms-auto">
                <Link to={`/cases/${caseId}/analysis?setup=1`}>
                  {t("legal.useInAnalysis")}
                  <Arrow className="size-4" aria-hidden />
                </Link>
              </Button>
            )}
          </div>

          {BUCKETS.map((bucket) => {
            const list = candidates.filter((c) => c.bucket === bucket);
            return (
              <section key={bucket} aria-labelledby={`bucket-${bucket}`} className="space-y-3">
                <div className="space-y-0.5">
                  <h3 id={`bucket-${bucket}`} className="flex items-center gap-2 text-base font-bold">
                    {t(`legal.buckets.${bucket}`)}
                    <span className="rounded-full bg-secondary px-2 py-px text-xs font-semibold text-muted-foreground tabular-nums">
                      {formatNumber(list.length)}
                    </span>
                  </h3>
                  <p className="text-sm text-muted-foreground">{t(`legal.bucketHint.${bucket}`)}</p>
                </div>
                {list.length === 0 ? (
                  <p className="rounded-xl bg-secondary/50 px-4 py-3 text-sm text-muted-foreground">{t("legal.bucketEmpty")}</p>
                ) : (
                  <ul className="space-y-3">
                    {list.map((c) => (
                      <CandidateCard key={c.id} candidate={c} readOnly={readOnly} onToggle={onToggle} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

function CandidateCard({
  candidate,
  readOnly,
  onToggle,
}: {
  candidate: LegalCandidate;
  readOnly: boolean;
  onToggle: (candidate: LegalCandidate, accepted: boolean) => void;
}) {
  const { t } = useTranslation();
  const openLegal = useOpenLegal();
  const [expanded, setExpanded] = useState(false);
  const s = candidate.legal_sources;
  const id = `accept-${candidate.id}`;
  const decision = candidate.accepted === true ? "accepted" : candidate.accepted === false ? "rejected" : "undecided";

  if (!s) {
    return (
      <li className="rounded-2xl border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground">
        {t("legal.unavailable")}
      </li>
    );
  }

  const Icon = TYPE_ICON[s.source_type];
  const ref = legalReference(t, s);
  const range = effectiveRange(t, s);
  const long = s.content.length > 360;

  return (
    <li
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-xs transition-colors sm:p-5",
        candidate.accepted === true && "border-status-ready/40 bg-status-ready/[0.03]",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="font-semibold">{ref || s.title}</h4>
            <LegalStatusBadge source={s} />
            {candidate.score != null && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("legal.score", { score: formatPercent(candidate.score <= 1 ? candidate.score * 100 : candidate.score) })}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {ref ? s.title : t(`legal.types.${s.source_type}`)}
            {range && <span> · {range}</span>}
          </p>
        </div>
      </div>

      {s.principle_text && (
        <p dir="auto" className="mt-3 rounded-lg border-s-4 border-brass bg-brass/10 px-3 py-2 text-sm leading-relaxed">
          <span className="font-semibold">{t("legal.principle")}: </span>
          {s.principle_text}
        </p>
      )}

      <p
        dir="auto"
        className={cn("mt-3 text-[15px] leading-relaxed whitespace-pre-wrap", !expanded && long && "line-clamp-4")}
      >
        {s.content}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3">
        <label
          htmlFor={id}
          className={cn(
            "inline-flex items-center gap-2.5 rounded-lg px-1 py-1 text-sm font-semibold",
            readOnly ? "cursor-not-allowed opacity-70" : "cursor-pointer",
          )}
        >
          <Checkbox
            id={id}
            checked={candidate.accepted === true}
            disabled={readOnly}
            onCheckedChange={(v) => onToggle(candidate, v === true)}
            className="size-5"
          />
          {t("legal.accept")}
        </label>
        <span
          className={cn(
            "text-xs",
            decision === "accepted" ? "font-semibold text-status-ready" : "text-muted-foreground",
          )}
        >
          {t(`legal.decision.${decision}`)}
        </span>
        <div className="ms-auto flex gap-1">
          {long && (
            <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
              {expanded ? t("common.showLess") : t("common.showMore")}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => openLegal(s.id)}>
            <Scale className="size-4" aria-hidden />
            {t("legal.sourceCard")}
          </Button>
        </div>
      </div>
    </li>
  );
}
