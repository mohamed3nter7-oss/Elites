import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpenText,
  BookPlus,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  FolderOpen,
  Inbox,
  Library,
  Loader2,
  MessageCircleQuestion,
  Plus,
  Scale,
  ScrollText,
  Sparkles,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STAGE_STYLE, StageBadge, daysUntil, useHearingWhen } from "@/features/cases/CaseStage";
import { useCases } from "@/features/cases/useCases";
import { useLibraryFiles } from "@/features/library/useAdminLibrary";
import { useAdminLibraryRequests, useMe, useMyLibraryRequests } from "@/features/library/useLibraryRequests";
import { calendarParts, formatDateTime, formatLongDate, formatNumber, formatPercent } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { CASE_STAGES, type CaseListRow, type CaseStage, type RunStatus, type TaskType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";

interface RecentRun {
  id: string;
  case_id: string;
  task_type: TaskType;
  status: RunStatus;
  created_at: string;
}

/** The lawyer's latest AI tasks across all cases. RLS limits rows to the owner. */
function useRecentRuns() {
  return useQuery({
    queryKey: ["runs", "recent"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("runs")
        .select("id, case_id, task_type, status, created_at")
        .order("created_at", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data as RecentRun[];
    },
  });
}

const TASK_ICON: Record<TaskType, LucideIcon> = {
  summary: ScrollText,
  timeline: CalendarClock,
  retrieval: Scale,
  analysis: BookOpenText,
  ask: MessageCircleQuestion,
};
const TASK_TAB: Record<TaskType, string> = {
  summary: "summary",
  timeline: "timeline",
  retrieval: "legal",
  analysis: "analysis",
  ask: "ask",
};
const RUN_STYLE: Record<RunStatus, { icon: LucideIcon; className: string; spin?: boolean }> = {
  queued: { icon: CircleDashed, className: "text-status-pending" },
  running: { icon: Loader2, className: "text-status-processing", spin: true },
  succeeded: { icon: CheckCircle2, className: "text-status-ready" },
  failed: { icon: XCircle, className: "text-status-failed" },
  canceled: { icon: XCircle, className: "text-status-pending" },
};

const HEARING_WINDOW_DAYS = 30;

/** Signed-in home: where every case stands, what is coming up, and what changed lately. */
export default function DashboardPage() {
  const { t } = useTranslation();
  const { profile, session } = useAuth();
  const cases = useCases();
  const runs = useRecentRuns();
  const isAdmin = useMe().data?.is_admin === true;

  const open = useMemo(() => (cases.data ?? []).filter((c) => c.status !== "archived"), [cases.data]);
  const stats = useMemo(() => {
    const byStage: Record<CaseStage, number> = { active: 0, deferred: 0, finished: 0 };
    for (const c of open) byStage[c.stage] += 1;
    const hearings = open
      .filter((c) => c.next_hearing_date && c.stage !== "finished")
      .map((c) => ({ row: c, days: daysUntil(c.next_hearing_date!) }))
      .filter((h) => h.days <= HEARING_WINDOW_DAYS && h.days >= -14)
      .sort((a, b) => a.days - b.days);
    const thisWeek = hearings.filter((h) => h.days >= 0 && h.days <= 7).length;
    return { byStage, hearings, thisWeek, total: open.length };
  }, [open]);

  const caseTitles = useMemo(() => new Map((cases.data ?? []).map((c) => [c.id, c.title])), [cases.data]);
  const recent = open.slice(0, 5);
  const nextHearing = stats.hearings.find((h) => h.days >= 0);

  const firstName = (profile?.full_name || session?.user.email || "").trim().split(/[\s@]+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t("dashboard.goodMorning") : t("dashboard.goodEvening");
  const loading = cases.isLoading;

  return (
    <div className="space-y-6">
      {/* ---- Hero -------------------------------------------------------------- */}
      <section className="relative overflow-hidden rounded-3xl bg-navy p-6 text-navy-foreground shadow-lg shadow-navy/20 sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -end-24 size-72 rounded-full bg-brass/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:18px_18px]"
        />
        <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-[1fr_20rem] lg:items-center">
          <div>
            <p className="text-sm text-navy-foreground/70">{formatLongDate(new Date())}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-balance sm:text-3xl">
              {firstName ? t("dashboard.greetingName", { greeting, name: firstName }) : greeting}
            </h1>
            <p className="mt-2 max-w-xl text-navy-foreground/80">
              {loading
                ? t("common.loading")
                : stats.total === 0
                  ? t("dashboard.introEmpty")
                  : t("dashboard.intro", {
                      active: formatNumber(stats.byStage.active),
                      hearings: formatNumber(stats.thisWeek),
                    })}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button asChild size="lg" className="bg-brass text-navy shadow-sm hover:bg-brass/90">
                <Link to="/cases?new=1">
                  <Plus className="size-4" aria-hidden />
                  {t("cases.new")}
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="text-navy-foreground ring-1 ring-white/20 hover:bg-white/10 hover:text-navy-foreground"
              >
                <Link to="/cases">
                  <FolderOpen className="size-4" aria-hidden />
                  {t("dashboard.allCases")}
                </Link>
              </Button>
            </div>
          </div>

          <NextHearingCard hearing={nextHearing} loading={loading} />
        </div>
      </section>

      {/* ---- KPIs -------------------------------------------------------------- */}
      <section aria-label={t("dashboard.overview")} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {CASE_STAGES.map((s, i) => (
          <StatTile
            key={s}
            index={i}
            to={`/cases?stage=${s}`}
            icon={STAGE_STYLE[s].icon}
            tone={STAGE_STYLE[s].chip}
            label={t(`stage.${s}Plural`)}
            value={stats.byStage[s]}
            caption={
              stats.total > 0
                ? t("dashboard.shareOfCases", { pct: formatPercent((stats.byStage[s] / stats.total) * 100) })
                : t("dashboard.noCasesYet")
            }
            loading={loading}
          />
        ))}
        <StatTile
          index={3}
          to="/cases?stage=deferred"
          icon={CalendarCheck2}
          tone="bg-brass/15 text-brass-ink ring-brass/30"
          label={t("dashboard.hearingsThisWeek")}
          value={stats.thisWeek}
          caption={t("dashboard.nextSevenDays")}
          loading={loading}
        />
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        {/* ---- Upcoming hearings ---------------------------------------------- */}
        <Panel
          className="lg:col-span-2"
          icon={CalendarClock}
          title={t("dashboard.upcomingHearings")}
          action={<PanelLink to="/cases?stage=deferred">{t("dashboard.viewDeferred")}</PanelLink>}
        >
          {loading ? (
            <ListSkeleton rows={3} />
          ) : stats.hearings.length === 0 ? (
            <EmptyLine icon={CalendarCheck2}>{t("dashboard.noHearings")}</EmptyLine>
          ) : (
            <ul className="divide-y">
              {stats.hearings.slice(0, 6).map(({ row }) => (
                <HearingRow key={row.id} row={row} />
              ))}
            </ul>
          )}
        </Panel>

        {/* ---- Stage distribution --------------------------------------------- */}
        <Panel icon={Sparkles} title={t("dashboard.caseProgress")}>
          {loading ? (
            <ListSkeleton rows={3} />
          ) : (
            <StageBreakdown byStage={stats.byStage} total={stats.total} />
          )}
        </Panel>

        {/* ---- Recently updated ----------------------------------------------- */}
        <Panel
          className="lg:col-span-2"
          icon={FolderOpen}
          title={t("dashboard.recentCases")}
          action={<PanelLink to="/cases">{t("dashboard.allCases")}</PanelLink>}
        >
          {loading ? (
            <ListSkeleton rows={4} />
          ) : recent.length === 0 ? (
            <div className="flex flex-col items-start gap-3 py-2">
              <p className="text-sm text-muted-foreground">{t("dashboard.introEmpty")}</p>
              <Button asChild>
                <Link to="/cases?new=1">
                  <Plus className="size-4" aria-hidden />
                  {t("cases.new")}
                </Link>
              </Button>
            </div>
          ) : (
            <ul className="divide-y">
              {recent.map((row) => (
                <li key={row.id}>
                  <Link
                    to={`/cases/${row.id}/files`}
                    className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-secondary/60"
                  >
                    <span aria-hidden className={cn("h-9 w-1 shrink-0 rounded-full", STAGE_STYLE[row.stage].bar)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium" dir="auto">{row.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[row.case_number, row.court].filter(Boolean).join(" · ") ||
                          t("dashboard.updated", { when: formatDateTime(row.updated_at) })}
                      </span>
                    </span>
                    <StageBadge stage={row.stage} className="hidden sm:inline-flex" />
                    <ArrowLeft
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* ---- Recent AI tasks -------------------------------------------------- */}
        <Panel icon={Sparkles} title={t("dashboard.recentTasks")}>
          {runs.isLoading ? (
            <ListSkeleton rows={4} />
          ) : (runs.data ?? []).length === 0 ? (
            <EmptyLine icon={Sparkles}>{t("dashboard.noTasks")}</EmptyLine>
          ) : (
            <ul className="space-y-1">
              {runs.data!.map((r) => {
                const Icon = TASK_ICON[r.task_type];
                const st = RUN_STYLE[r.status];
                return (
                  <li key={r.id}>
                    <Link
                      to={`/cases/${r.case_id}/${TASK_TAB[r.task_type]}`}
                      className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-secondary/60"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary">
                        <Icon className="size-4 text-primary" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t(`history.tasks.${r.task_type}`)}</span>
                        <span className="block truncate text-xs text-muted-foreground" dir="auto">
                          {caseTitles.get(r.case_id) ?? "—"}
                        </span>
                      </span>
                      <span className={cn("inline-flex items-center gap-1 text-xs font-medium", st.className)}>
                        <st.icon className={cn("size-3.5", st.spin && "animate-spin")} aria-hidden />
                        <span className="hidden sm:inline">{t(`runs.status.${r.status}`)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div className={cn("grid grid-cols-1 gap-4 lg:gap-6", isAdmin && "md:grid-cols-2")}>
        <LibraryRequestsCard />
        {isAdmin && <AdminCard />}
      </div>
    </div>
  );
}

// ---- Pieces ---------------------------------------------------------------------

function NextHearingCard({
  hearing,
  loading,
}: {
  hearing: { row: CaseListRow; days: number } | undefined;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const when = useHearingWhen();
  const box = "rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15 backdrop-blur-sm";
  if (loading) return <div className={cn(box, "h-28 animate-pulse")} />;
  if (!hearing) {
    return (
      <div className={cn(box, "flex items-center gap-3")}>
        <CalendarCheck2 className="size-8 shrink-0 text-brass" aria-hidden />
        <div>
          <p className="text-sm font-semibold">{t("dashboard.nextHearing")}</p>
          <p className="text-sm text-navy-foreground/70">{t("dashboard.noHearingsShort")}</p>
        </div>
      </div>
    );
  }
  const parts = calendarParts(hearing.row.next_hearing_date!);
  return (
    <Link
      to={`/cases/${hearing.row.id}/files`}
      className={cn(box, "group flex items-center gap-4 transition-colors hover:bg-white/[0.12]")}
    >
      <span className="flex size-16 shrink-0 flex-col items-center justify-center rounded-xl bg-brass text-navy shadow-md">
        <span className="text-[11px] leading-none font-semibold">{parts.month}</span>
        <span className="text-2xl leading-tight font-bold">{parts.day}</span>
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold tracking-wide text-brass uppercase">{t("dashboard.nextHearing")}</span>
        <span className="mt-0.5 block truncate font-semibold" dir="auto">{hearing.row.title}</span>
        <span className="block text-sm text-navy-foreground/70">
          {parts.weekday} · {when(hearing.row.next_hearing_date!)}
        </span>
      </span>
    </Link>
  );
}

function StatTile({
  to,
  icon: Icon,
  tone,
  label,
  value,
  caption,
  loading,
  index,
}: {
  to: string;
  icon: LucideIcon;
  tone: string;
  label: string;
  value: number;
  caption: string;
  loading: boolean;
  index: number;
}) {
  return (
    <Link
      to={to}
      style={{ animationDelay: `${index * 60}ms` }}
      className="group relative flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-xs transition-all animate-in fade-in slide-in-from-bottom-2 fill-mode-backwards duration-500 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:animate-none sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <span className={cn("flex size-9 items-center justify-center rounded-xl ring-1 ring-inset", tone)}>
          <Icon className="size-4.5" aria-hidden />
        </span>
      </div>
      {loading ? (
        <Skeleton className="h-9 w-16" />
      ) : (
        <span className="text-3xl leading-none font-bold tracking-tight tabular-nums sm:text-4xl">{formatNumber(value)}</span>
      )}
      <span className="text-xs text-muted-foreground">{caption}</span>
    </Link>
  );
}

function Panel({
  icon: Icon,
  title,
  action,
  className,
  children,
}: {
  icon: LucideIcon;
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("flex flex-col rounded-2xl border bg-card p-5 shadow-xs", className)}>
      <header className="mb-3 flex items-center gap-2">
        <Icon className="size-4 text-brass-ink" aria-hidden />
        <h2 className="text-base font-semibold">{title}</h2>
        {action && <div className="ms-auto">{action}</div>}
      </header>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function PanelLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}

function EmptyLine({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
      <Icon className="size-5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

function HearingRow({ row }: { row: CaseListRow }) {
  const when = useHearingWhen();
  const n = daysUntil(row.next_hearing_date!);
  const parts = calendarParts(row.next_hearing_date!);
  return (
    <li>
      <Link
        to={`/cases/${row.id}/files`}
        className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-secondary/60"
      >
        <span
          className={cn(
            "flex size-12 shrink-0 flex-col items-center justify-center rounded-xl ring-1 ring-inset",
            n < 0
              ? "bg-status-failed/10 text-status-failed ring-status-failed/20"
              : n <= 3
                ? "bg-status-review/12 text-warn-ink ring-status-review/25"
                : "bg-secondary text-foreground ring-border",
          )}
        >
          <span className="text-[10px] leading-none font-semibold">{parts.month}</span>
          <span className="text-lg leading-tight font-bold">{parts.day}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium" dir="auto">{row.title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[parts.weekday, row.court].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
            n < 0
              ? "bg-status-failed/10 text-status-failed"
              : n <= 3
                ? "bg-status-review/12 text-warn-ink"
                : "bg-secondary text-muted-foreground",
          )}
        >
          {when(row.next_hearing_date!)}
        </span>
      </Link>
    </li>
  );
}

function StageBreakdown({ byStage, total }: { byStage: Record<CaseStage, number>; total: number }) {
  const { t } = useTranslation();
  if (total === 0) return <EmptyLine icon={FolderOpen}>{t("dashboard.noCasesYet")}</EmptyLine>;
  return (
    <div className="space-y-5">
      <div>
        <p className="text-3xl font-bold tabular-nums">{formatNumber(total)}</p>
        <p className="text-sm text-muted-foreground">{t("dashboard.openCases")}</p>
      </div>
      <div
        className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-secondary"
        role="img"
        aria-label={CASE_STAGES.map((s) => `${t(`stage.${s}`)}: ${formatNumber(byStage[s])}`).join("، ")}
      >
        {CASE_STAGES.filter((s) => byStage[s] > 0).map((s) => (
          <span
            key={s}
            className={cn("h-full transition-[width] duration-700 first:rounded-s-full last:rounded-e-full", STAGE_STYLE[s].bar)}
            style={{ width: `${(byStage[s] / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="space-y-2.5">
        {CASE_STAGES.map((s) => {
          return (
            <li key={s}>
              <Link
                to={`/cases?stage=${s}`}
                className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1 text-sm transition-colors hover:bg-secondary/60"
              >
                <span aria-hidden className={cn("size-2.5 rounded-full", STAGE_STYLE[s].dot)} />
                <span className="flex-1">{t(`stage.${s}`)}</span>
                <span className="font-semibold tabular-nums">{formatNumber(byStage[s])}</span>
                <span className="w-12 text-end text-xs text-muted-foreground tabular-nums">
                  {formatPercent((byStage[s] / total) * 100)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LibraryRequestsCard() {
  const { t } = useTranslation();
  const { data, isLoading } = useMyLibraryRequests();
  const open = (data ?? []).filter((r) => r.status === "pending" || r.status === "in_review").length;
  const added = (data ?? []).filter((r) => r.status === "added").length;
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-5 shadow-xs">
      <span className="flex size-11 items-center justify-center rounded-xl bg-accent">
        <BookPlus className="size-5 text-primary" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">{t("dashboard.libraryTitle")}</h2>
        <p className="text-sm text-muted-foreground">
          {isLoading
            ? t("common.loading")
            : (data ?? []).length === 0
              ? t("dashboard.libraryEmpty")
              : t("dashboard.libraryStats", { open: formatNumber(open), added: formatNumber(added) })}
        </p>
      </div>
      <Button asChild variant="outline">
        <Link to="/library-requests">{t("dashboard.libraryOpen")}</Link>
      </Button>
    </section>
  );
}

function AdminCard() {
  const { t } = useTranslation();
  const requests = useAdminLibraryRequests(true);
  const files = useLibraryFiles(true);
  const pending = (requests.data ?? []).filter((r) => r.status === "pending").length;
  const indexed = (files.data ?? []).filter((f) => f.ingestion_status === "indexed").length;
  return (
    <section className="relative overflow-hidden rounded-2xl border border-brass/30 bg-gradient-to-br from-accent/70 to-card p-5 shadow-xs">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-11 items-center justify-center rounded-xl bg-navy">
          <Library className="size-5 text-brass" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t("dashboard.adminTitle")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("dashboard.adminStats", { pending: formatNumber(pending), indexed: formatNumber(indexed) })}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link to="/admin/library">
            <Library className="size-4" aria-hidden />
            {t("nav.adminLibrary")}
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to="/admin/library-requests">
            <Inbox className="size-4" aria-hidden />
            {t("nav.adminRequests")}
            {pending > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                {formatNumber(pending)}
              </span>
            )}
          </Link>
        </Button>
      </div>
    </section>
  );
}
