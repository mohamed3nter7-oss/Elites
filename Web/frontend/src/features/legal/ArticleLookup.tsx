import { BookOpenCheck, BookPlus, Loader2, Search, SearchX } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LibraryRequestDialog } from "@/features/library/LibraryRequestDialog";
import { errorText } from "@/lib/api";
import { localizeDigits } from "@/lib/format";
import { LegalStatusBadge, pageLabel, useOpenLegal } from "./LegalBits";
import { useArticleLookup, type ArticleQuery } from "./useLegal";

/** Laws a criminal-defense lawyer looks up most; any other law can be typed in. */
const LAWS = [
  { key: "penal", number: "58", year: 1937 },
  { key: "cpp", number: "150", year: 1950 },
  { key: "cppNew", number: "174", year: 2025 },
  { key: "drugs", number: "182", year: 1960 },
  { key: "weapons", number: "394", year: 1954 },
] as const;
const OTHER = "other";

/**
 * FR-G8 exact article look-up: the text from the library with its source, or a clear
 * "not found". Never a search, never a model, never a guess.
 */
export function ArticleLookup() {
  const { t } = useTranslation();
  const openLegal = useOpenLegal();
  const [law, setLaw] = useState<string>("penal");
  const [number, setNumber] = useState("");
  const [year, setYear] = useState("");
  const [article, setArticle] = useState("");
  const [query, setQuery] = useState<ArticleQuery | null>(null);
  const lookup = useArticleLookup(query);
  const [requestOpen, setRequestOpen] = useState(false);

  const preset = LAWS.find((l) => l.key === law);
  const lawNumber = preset ? preset.number : number.trim();
  const lawYear = preset ? preset.year : Number.parseInt(year, 10);
  const ready = !!article.trim() && !!lawNumber && Number.isFinite(lawYear) && lawYear >= 1800 && lawYear <= 2100;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setQuery({ law_number: lawNumber, law_year: lawYear, article: article.trim() });
  }

  return (
    <section aria-labelledby="lookup-title" className="space-y-4 rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
      <div className="space-y-1">
        <h3 id="lookup-title" className="flex items-center gap-2 font-semibold">
          <BookOpenCheck className="size-4 text-primary" aria-hidden />
          {t("legal.lookup.title")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("legal.lookup.body")}</p>
      </div>

      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="lookup-law">{t("legal.lookup.law")}</Label>
          <Select value={law} onValueChange={setLaw}>
            <SelectTrigger id="lookup-law" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LAWS.map((l) => (
                <SelectItem key={l.key} value={l.key}>
                  {t(`legal.lookup.laws.${l.key}`)}
                </SelectItem>
              ))}
              <SelectItem value={OTHER}>{t("legal.lookup.otherLaw")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {!preset && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lookup-number">{t("legal.lookup.lawNumber")}</Label>
              <Input id="lookup-number" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={20} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lookup-year">{t("legal.lookup.lawYear")}</Label>
              <Input id="lookup-year" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} maxLength={4} />
            </div>
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="lookup-article">{t("legal.lookup.article")}</Label>
            <Input
              id="lookup-article"
              value={article}
              onChange={(e) => setArticle(e.target.value)}
              placeholder={t("legal.lookup.articlePlaceholder")}
              maxLength={30}
              dir="auto"
            />
          </div>
          <Button type="submit" disabled={!ready || lookup.isFetching}>
            {lookup.isFetching ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Search className="size-4" aria-hidden />}
            {t("legal.lookup.search")}
          </Button>
        </div>
      </form>

      {query && !lookup.isFetching && (
        <div aria-live="polite">
          {lookup.isError ? (
            <p className="rounded-xl bg-status-failed/10 px-3 py-2.5 text-sm text-status-failed">{errorText(t, lookup.error)}</p>
          ) : lookup.data && !lookup.data.found ? (
            <div className="flex gap-3 rounded-xl bg-secondary px-3 py-3 text-sm">
              <SearchX className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="space-y-1">
                <p className="font-medium">
                  {t("legal.lookup.notFound", {
                    article: localizeDigits(query.article),
                    number: localizeDigits(query.law_number),
                    year: localizeDigits(query.law_year),
                  })}
                </p>
                <p className="text-muted-foreground">{t("legal.lookup.notFoundHint")}</p>
                <Button variant="link" size="sm" className="h-auto gap-1.5 px-0" onClick={() => setRequestOpen(true)}>
                  <BookPlus className="size-4" aria-hidden />
                  {t("library.requestThisLaw")}
                </Button>
              </div>
            </div>
          ) : (
            <ul className="space-y-3">
              {lookup.data?.articles.map((a) => (
                <li key={a.legal_source_id} className="space-y-2 rounded-xl border bg-secondary/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{t("legal.article", { n: localizeDigits(a.article_number) })}</span>
                    <LegalStatusBadge source={{ status: a.status, effective_from: a.effective_from, effective_to: null }} />
                    {a.source_page && <span className="text-xs text-muted-foreground">{pageLabel(t, a.source_page)}</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">{a.title}</p>
                  <p dir="auto" className="line-clamp-6 text-sm leading-relaxed whitespace-pre-wrap">
                    {a.content}
                  </p>
                  <Button variant="link" size="sm" className="h-auto px-0" onClick={() => openLegal(a.legal_source_id)}>
                    {t("legal.sourceCard")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <LibraryRequestDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        initial={
          query
            ? {
                kind: "law",
                title: preset ? t(`legal.lookup.laws.${preset.key}`) : "",
                law_number: query.law_number,
                law_year: query.law_year,
              }
            : undefined
        }
      />
    </section>
  );
}
