import {
  AlertCircle,
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  EyeOff,
  Eye,
  FileStack,
  Gavel,
  Library,
  Loader2,
  MoreVertical,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  SearchX,
  ShieldAlert,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { FullPageSpinner } from "@/components/FullPageSpinner";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatDateTime, formatNumber, localizeDigits } from "@/lib/format";
import type { IngestionStatus, LegalSourceType, LibraryFile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LibraryUploadDialog } from "./LibraryUploadDialog";
import {
  isIngesting,
  openLibraryFile,
  useLibraryFiles,
  useReindexLibraryFile,
  useSetLibraryFileVisibility,
} from "./useAdminLibrary";
import { useMe } from "./useLibraryRequests";

/** WF-00 normally finishes a law in a few minutes; past this the run probably died. */
const STUCK_AFTER_MS = 30 * 60_000;

const TYPE_ICON: Record<LegalSourceType, LucideIcon> = {
  legislation: ScrollText,
  case_law: Gavel,
  doctrine: BookMarked,
};

const INGESTION_STYLE: Record<IngestionStatus, { icon: LucideIcon; className: string; spin?: boolean }> = {
  not_started: { icon: CircleDashed, className: "bg-status-pending/10 text-status-pending" },
  queued: { icon: CircleDashed, className: "bg-status-pending/10 text-status-pending" },
  processing: { icon: Loader2, className: "bg-status-processing/10 text-status-processing", spin: true },
  indexed: { icon: CheckCircle2, className: "bg-status-ready/10 text-status-ready" },
  failed: { icon: XCircle, className: "bg-status-failed/10 text-status-failed" },
};

const FILTERS = ["all", "indexed", "working", "failed", "hidden"] as const;
type Filter = (typeof FILTERS)[number];

function matches(f: LibraryFile, filter: Filter) {
  switch (filter) {
    case "all":
      return true;
    case "indexed":
      return f.ingestion_status === "indexed" && f.treatment === "index";
    case "working":
      return isIngesting(f);
    case "failed":
      return f.ingestion_status === "failed";
    case "hidden":
      return f.treatment !== "index";
  }
}

/** Admin: the legal library the AI searches, with uploads and indexing progress. */
export function AdminLibraryPage() {
  const { t } = useTranslation();
  const me = useMe();
  const isAdmin = me.data?.is_admin === true;
  const { data, isLoading, isError, refetch } = useLibraryFiles(isAdmin);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const stats = useMemo(() => {
    const files = data ?? [];
    return {
      files: files.length,
      indexed: files.filter((f) => f.ingestion_status === "indexed").length,
      working: files.filter(isIngesting).length,
      articles: files.reduce((n, f) => n + (f.treatment === "index" ? (f.article_count ?? 0) : 0), 0),
    };
  }, [data]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(FILTERS.map((k) => [k, 0])) as Record<Filter, number>;
    for (const f of data ?? []) for (const k of FILTERS) if (matches(f, k)) c[k] += 1;
    return c;
  }, [data]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? [])
      .filter((f) => matches(f, filter))
      .filter((f) => !q || [f.title, f.file_name, f.law_number, f.law_year?.toString()].some((v) => v?.toLowerCase().includes(q)));
  }, [data, filter, query]);

  if (me.isLoading) return <FullPageSpinner />;
  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
        <ShieldAlert className="size-8 text-muted-foreground" aria-hidden />
        <p>{t("errors.forbidden")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.adminGroup")}
        title={t("adminLibrary.title")}
        description={t("adminLibrary.subtitle")}
        actions={
          <Button size="lg" onClick={() => setUploadOpen(true)}>
            <Plus className="size-4" aria-hidden />
            {t("adminLibrary.add")}
          </Button>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Library} label={t("adminLibrary.stats.files")} value={stats.files} loading={isLoading} />
        <Stat icon={CheckCircle2} label={t("adminLibrary.stats.indexed")} value={stats.indexed} loading={isLoading} />
        <Stat
          icon={Loader2}
          spin={stats.working > 0}
          label={t("adminLibrary.stats.working")}
          value={stats.working}
          loading={isLoading}
        />
        <Stat icon={FileStack} label={t("adminLibrary.stats.articles")} value={stats.articles} loading={isLoading} />
      </section>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("adminLibrary.searchPlaceholder")}
            aria-label={t("common.search")}
            className="h-11 bg-card ps-9"
          />
        </div>
        <div role="tablist" className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
          {FILTERS.map((key) => (
            <button
              key={key}
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-all",
                filter === key
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground",
              )}
            >
              {t(`adminLibrary.filter.${key}`)}
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs tabular-nums",
                  filter === key ? "bg-primary-foreground/15" : "bg-secondary",
                )}
              >
                {formatNumber(counts[key])}
              </span>
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
          <AlertCircle className="size-8 text-destructive" aria-hidden />
          <p>{t("adminLibrary.loadError")}</p>
          <Button variant="outline" onClick={() => refetch()}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : (data ?? []).length === 0 ? (
        <section className="rounded-3xl border bg-card px-6 py-12 text-center shadow-xs">
          <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-accent">
            <Library className="size-7 text-primary" aria-hidden />
          </span>
          <h2 className="text-lg font-bold">{t("adminLibrary.emptyTitle")}</h2>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">{t("adminLibrary.emptyBody")}</p>
          <Button size="lg" className="mt-6" onClick={() => setUploadOpen(true)}>
            <Plus className="size-4" aria-hidden />
            {t("adminLibrary.add")}
          </Button>
        </section>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          <SearchX className="size-8" aria-hidden />
          <p>{t("adminLibrary.noMatch")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((f, i) => (
            <LibraryFileRow key={f.id} file={f} index={i} />
          ))}
        </ul>
      )}

      <LibraryUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  loading,
  spin,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  loading: boolean;
  spin?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        {label}
        <Icon className={cn("size-4 text-brass-ink", spin && "animate-spin")} aria-hidden />
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-14" />
      ) : (
        <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{formatNumber(value)}</p>
      )}
    </div>
  );
}

function IngestionChip({ file }: { file: LibraryFile }) {
  const { t } = useTranslation();
  const style = INGESTION_STYLE[file.ingestion_status];
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold", style.className)}>
      <style.icon className={cn("size-3.5", style.spin && "animate-spin")} aria-hidden />
      {t(`adminLibrary.ingestion.${file.ingestion_status}`)}
    </span>
  );
}

/** WF-00 writes short codes ("no_text", "workflow_error: <node>: <message>"); show them in words. */
function useIngestionMessage() {
  const { t } = useTranslation();
  return (message: string | null) => {
    if (!message) return null;
    const code = message.split(":")[0].trim();
    const known = ["dispatch_failed", "no_text", "no_articles", "workflow_error"];
    return known.includes(code) ? t(`adminLibrary.failure.${code}`) : message;
  };
}

function LibraryFileRow({ file, index }: { file: LibraryFile; index: number }) {
  const { t } = useTranslation();
  const reindex = useReindexLibraryFile();
  const visibility = useSetLibraryFileVisibility();
  const describe = useIngestionMessage();
  const [opening, setOpening] = useState(false);
  const Icon = TYPE_ICON[file.source_type] ?? ScrollText;
  const hidden = file.treatment !== "index";
  const working = isIngesting(file);
  const stuck =
    file.ingestion_status === "processing" &&
    file.ingestion_started_at !== null &&
    Date.now() - new Date(file.ingestion_started_at).getTime() > STUCK_AFTER_MS;

  async function view() {
    setOpening(true);
    try {
      await openLibraryFile(file.id);
    } catch (err) {
      toast.error(errorText(t, err, "file_not_found"));
    } finally {
      setOpening(false);
    }
  }

  function runReindex() {
    reindex.mutate(file.id, {
      onSuccess: () => toast.success(t("adminLibrary.reindexToast")),
      onError: (err) => toast.error(errorText(t, err)),
    });
  }

  function toggleHidden() {
    visibility.mutate(
      { id: file.id, searchable: hidden },
      {
        onSuccess: () => toast.success(hidden ? t("adminLibrary.shownToast") : t("adminLibrary.hiddenToast")),
        onError: (err) => toast.error(errorText(t, err)),
      },
    );
  }

  const lawRef =
    file.law_number || file.law_year
      ? t("library.lawRef", {
          number: localizeDigits(file.law_number ?? "—"),
          year: file.law_year ? localizeDigits(file.law_year) : "—",
        })
      : null;

  return (
    <li
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-xs transition-all animate-in fade-in slide-in-from-bottom-2 fill-mode-backwards duration-400 motion-reduce:animate-none sm:p-5",
        hidden && "bg-card/60",
      )}
    >
      <div className="flex items-start gap-4">
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-xl",
            hidden ? "bg-secondary text-muted-foreground" : "bg-navy text-brass",
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={cn("font-semibold", hidden && "text-muted-foreground")} dir="auto">
              {file.title || file.file_name}
            </h3>
            {hidden && (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                <EyeOff className="size-3" aria-hidden />
                {t("adminLibrary.hiddenBadge")}
              </span>
            )}
          </div>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
            <span>{t(`adminLibrary.type.${file.source_type}`)}</span>
            {lawRef && <span>{lawRef}</span>}
            <span>{t(`adminLibrary.legalStatus.${file.status}`)}</span>
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <IngestionChip file={file} />
            {file.article_count !== null && file.ingestion_status === "indexed" && (
              <span>{t("adminLibrary.articles", { n: formatNumber(file.article_count) })}</span>
            )}
            {file.page_count !== null && <span>{t("adminLibrary.pages", { n: formatNumber(file.page_count) })}</span>}
            <span>
              {working && file.ingestion_started_at
                ? t("adminLibrary.startedAt", { when: formatDateTime(file.ingestion_started_at) })
                : t("adminLibrary.updatedAt", { when: formatDateTime(file.ingested_at ?? file.updated_at) })}
            </span>
          </div>

          {file.ingestion_status === "failed" && (
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-status-failed/8 p-2.5 text-sm text-status-failed">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{describe(file.ingestion_message) ?? t("adminLibrary.failure.generic")}</span>
            </p>
          )}
          {stuck && (
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-status-review/12 p-2.5 text-sm text-warn-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{t("adminLibrary.stuck")}</span>
            </p>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="-me-2 size-8 shrink-0 text-muted-foreground" aria-label={t("adminLibrary.actions")}>
              {opening || reindex.isPending || visibility.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <MoreVertical className="size-4" aria-hidden />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!file.storage_path} onSelect={view}>
              <ExternalLink className="size-4" aria-hidden />
              {t("adminLibrary.viewPdf")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!file.storage_path || (working && !stuck)} onSelect={runReindex}>
              <RefreshCw className="size-4" aria-hidden />
              {file.ingestion_status === "failed" ? t("adminLibrary.retry") : t("adminLibrary.reindex")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={toggleHidden}>
              {hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
              {hidden ? t("adminLibrary.show") : t("adminLibrary.hide")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
