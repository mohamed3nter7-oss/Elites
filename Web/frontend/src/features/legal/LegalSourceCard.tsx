import { Info, Quote, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCalendarDate, formatNumber } from "@/lib/format";
import { effectiveRange, legalReference, LegalStatusBadge, TYPE_ICON } from "./LegalBits";
import { useLegalSource } from "./useLegal";

/**
 * S-09 Legal source card. Shows the library record only (title, numbers, status, dates,
 * file and page, text); the AI adds nothing here. Opened through ?legal=<id>.
 */
export function LegalSourceCard() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const id = params.get("legal");
  const source = useLegalSource(id);
  const s = source.data;
  const file = s?.legal_source_files ?? null;
  const Icon = s ? TYPE_ICON[s.source_type] : null;

  function close() {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("legal");
        return next;
      },
      { preventScrollReset: true },
    );
  }

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && close()}>
      <SheetContent
        side={i18n.language === "ar" ? "left" : "right"}
        showCloseButton={false}
        className="w-full gap-0 p-0 sm:max-w-xl"
      >
        <div className="flex items-start gap-3 border-b px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t("legal.card.title")}</p>
            <SheetTitle className="text-lg leading-snug">{s?.title ?? t("legal.card.title")}</SheetTitle>
            <SheetDescription className="text-sm">{s ? legalReference(t, s) : " "}</SheetDescription>
          </div>
          <Button size="icon-sm" variant="ghost" onClick={close} aria-label={t("common.close")} title={t("common.close")}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {source.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : source.isError ? (
            <p className="rounded-xl bg-status-failed/10 px-4 py-3 text-sm text-status-failed">{t("legal.card.loadError")}</p>
          ) : !s ? (
            <p className="rounded-xl bg-secondary px-4 py-3 text-sm">{t("legal.unavailable")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-6 items-center gap-1 rounded-full bg-primary/10 px-2 text-[11px] font-semibold text-primary">
                  {Icon && <Icon className="size-3" aria-hidden />}
                  {t(`legal.types.${s.source_type}`)}
                </span>
                <LegalStatusBadge source={s} />
                {effectiveRange(t, s) && <span className="text-xs text-muted-foreground">{effectiveRange(t, s)}</span>}
              </div>

              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border bg-secondary/30 p-4 text-sm">
                {file && <Field label={t("legal.card.file")}>{file.title}</Field>}
                {file?.version_label && <Field label={t("legal.card.version")}>{file.version_label}</Field>}
                {s.court && <Field label={t("legal.card.court")}>{s.court}</Field>}
                {s.ruling_date && (
                  <Field label={t("legal.card.rulingDate")}>{formatCalendarDate(s.ruling_date, "exact")}</Field>
                )}
                {s.source_page && <Field label={t("legal.card.page")}>{formatNumber(s.source_page)}</Field>}
                {file?.status_note && <Field label={t("legal.card.statusNote")}>{file.status_note}</Field>}
              </dl>

              {s.heading && (
                <section className="space-y-1">
                  <h3 className="text-xs font-semibold text-muted-foreground">{t("legal.card.heading")}</h3>
                  <p dir="auto" className="font-medium">
                    {s.heading}
                  </p>
                </section>
              )}

              {s.principle_text && (
                <section className="space-y-1.5 rounded-xl border-s-4 border-brass bg-brass/10 px-4 py-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                    <Quote className="size-3.5" aria-hidden />
                    {t("legal.principle")}
                  </h3>
                  <p dir="auto" className="leading-relaxed whitespace-pre-wrap">
                    {s.principle_text}
                  </p>
                </section>
              )}

              <section className="space-y-1.5">
                <h3 className="text-xs font-semibold text-muted-foreground">{t("legal.card.text")}</h3>
                <p dir="auto" className="text-base leading-loose whitespace-pre-wrap">
                  {s.content}
                </p>
              </section>
            </>
          )}
        </div>

        <p className="flex items-start gap-2 border-t bg-secondary/40 px-5 py-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t("legal.card.sourceOnly")}
        </p>
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd dir="auto" className="min-w-0 font-medium break-words">
        {children}
      </dd>
    </>
  );
}
