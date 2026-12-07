import { AlertCircle, FolderPlus, Plus, Search, SearchX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import type { CaseListRow } from "@/lib/types";
import { PageHeader } from "@/components/PageHeader";
import { cn } from "@/lib/utils";
import { ArchiveCaseDialog } from "./ArchiveCaseDialog";
import { CaseCard } from "./CaseCard";
import { CaseFormDialog } from "./CaseFormDialog";
import { STAGE_STYLE, StageDialog } from "./CaseStage";
import { useCases, useCreateCase, useDeleteCase, useUpdateCase, type CaseInput } from "./useCases";

/** "all" is every case that is not archived; the stages split it; "archived" is the rest. */
const FILTERS = ["all", "active", "deferred", "finished", "archived"] as const;
type Filter = (typeof FILTERS)[number];

function isFilter(v: string | null): v is Filter {
  return FILTERS.includes(v as Filter);
}

export function CasesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useCases();
  const createCase = useCreateCase();
  const updateCase = useUpdateCase();
  const deleteCase = useDeleteCase();
  const [deleting, setDeleting] = useState<CaseListRow | null>(null);

  const [params, setParams] = useSearchParams();
  const stageParam = params.get("stage");
  const filter: Filter = isFilter(stageParam) ? stageParam : "all";
  const [query, setQuery] = useState("");
  const [staging, setStaging] = useState<CaseListRow | null>(null);

  function setFilter(next: Filter) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "all") p.delete("stage");
        else p.set("stage", next);
        return p;
      },
      { replace: true },
    );
  }
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CaseListRow | null>(null);
  const [archiving, setArchiving] = useState<CaseListRow | null>(null);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, active: 0, deferred: 0, finished: 0, archived: 0 };
    for (const row of data ?? []) {
      if (row.status === "archived") c.archived += 1;
      else {
        c.all += 1;
        c[row.stage] += 1;
      }
    }
    return c;
  }, [data]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? [])
      .filter((c) =>
        filter === "archived"
          ? c.status === "archived"
          : c.status !== "archived" && (filter === "all" || c.stage === filter),
      )
      .filter(
        (c) =>
          !q ||
          [c.title, c.case_number, c.court, c.description].some((v) => v?.toLowerCase().includes(q)),
      );
  }, [data, filter, query]);

  // The dashboard's "New case" button lands here with ?new=1.
  useEffect(() => {
    if (params.get("new") === "1") {
      setEditing(null);
      setFormOpen(true);
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.delete("new");
          return p;
        },
        { replace: true },
      );
    }
  }, [params, setParams]);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function handleSubmit(input: CaseInput) {
    if (editing) {
      updateCase.mutate(
        { id: editing.id, patch: input },
        {
          onSuccess: () => {
            toast.success(t("cases.savedToast"));
            setFormOpen(false);
          },
          onError: (err) => toast.error(errorText(t, err)),
        },
      );
    } else {
      createCase.mutate(input, {
        onSuccess: (row) => {
          toast.success(t("cases.createdToast"));
          setFormOpen(false);
          navigate(`/cases/${row.id}/files`);
        },
        onError: (err) => toast.error(errorText(t, err)),
      });
    }
  }

  function setArchived(row: CaseListRow, archived: boolean) {
    updateCase.mutate(
      { id: row.id, patch: { status: archived ? "archived" : "active" } },
      {
        onSuccess: () => {
          toast.success(archived ? t("cases.archivedToast") : t("cases.unarchivedToast"));
          setArchiving(null);
        },
        onError: (err) => toast.error(errorText(t, err)),
      },
    );
  }

  function confirmDelete() {
    if (!deleting) return;
    deleteCase.mutate(deleting.id, {
      onSuccess: () => {
        toast.success(t("cases.deletedToast"));
        setDeleting(null);
      },
      onError: (err) => toast.error(errorText(t, err)),
    });
  }

  const hasNoCases = !isLoading && !isError && (data?.length ?? 0) === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("cases.title")}
        description={t("cases.subtitle")}
        actions={
          !hasNoCases && (
            <Button size="lg" onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              {t("cases.new")}
            </Button>
          )
        }
      />

      {hasNoCases ? (
        <EmptyCases onCreate={openCreate} />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("cases.searchPlaceholder")}
                aria-label={t("common.search")}
                className="h-11 bg-card ps-9"
              />
            </div>
          </div>
          <div
            role="tablist"
            aria-label={t("stage.filterLabel")}
            className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
          >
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
                {key !== "all" && key !== "archived" && (
                  <span aria-hidden className={cn("size-2 rounded-full", STAGE_STYLE[key].dot)} />
                )}
                {key === "all" ? t("stage.all") : key === "archived" ? t("cases.archived") : t(`stage.${key}`)}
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

          {isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-40 rounded-2xl" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-10 text-center">
              <AlertCircle className="size-8 text-destructive" aria-hidden />
              <p>{t("cases.loadError")}</p>
              <Button variant="outline" onClick={() => refetch()}>
                {t("common.tryAgain")}
              </Button>
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
              <SearchX className="size-8" aria-hidden />
              <p>
                {query.trim()
                  ? t("cases.noResults", { query: query.trim() })
                  : filter === "archived"
                    ? t("cases.noArchived")
                    : t("stage.noneInFilter")}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((row, i) => (
                <CaseCard
                  key={row.id}
                  row={row}
                  index={i}
                  onDelete={setDeleting}
                  onChangeStage={setStaging}
                  onEdit={(r) => {
                    setEditing(r);
                    setFormOpen(true);
                  }}
                  onToggleArchive={(r) => (r.status === "archived" ? setArchived(r, false) : setArchiving(r))}
                />
              ))}
            </div>
          )}
        </>
      )}

      <CaseFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={editing}
        busy={createCase.isPending || updateCase.isPending}
        onSubmit={handleSubmit}
      />
      <ConfirmDeleteDialog
        open={Boolean(deleting)}
        busy={deleteCase.isPending}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={confirmDelete}
        title={t("cases.deleteTitle", { title: deleting?.title ?? "" })}
        body={
          <>
            <p>{t("cases.deleteBody")}</p>
            <p className="font-medium text-foreground">{t("common.cannotUndo")}</p>
          </>
        }
        confirmLabel={t("cases.delete")}
      />
      <StageDialog caseRow={staging} open={Boolean(staging)} onOpenChange={(open) => !open && setStaging(null)} />
      <ArchiveCaseDialog
        open={Boolean(archiving)}
        busy={updateCase.isPending}
        onOpenChange={(open) => !open && setArchiving(null)}
        onConfirm={() => archiving && setArchived(archiving, true)}
      />
    </div>
  );
}

function EmptyCases({ onCreate }: { onCreate: () => void }) {
  const { t } = useTranslation();
  const steps = [
    { title: t("cases.step1Title"), body: t("cases.step1Body") },
    { title: t("cases.step2Title"), body: t("cases.step2Body") },
    { title: t("cases.step3Title"), body: t("cases.step3Body") },
  ];
  return (
    <section className="rounded-3xl border bg-card px-6 py-12 text-center shadow-xs sm:px-12">
      <span className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-accent">
        <FolderPlus className="size-7 text-primary" aria-hidden />
      </span>
      <h2 className="text-xl font-bold">{t("cases.emptyTitle")}</h2>
      <p className="mx-auto mt-2 max-w-md text-muted-foreground">{t("cases.emptyBody")}</p>
      <ol className="mx-auto mt-8 grid max-w-3xl gap-4 text-start sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="rounded-2xl bg-secondary/70 p-4">
            <span className="mb-2 flex size-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              {formatNumber(i + 1)}
            </span>
            <p className="font-semibold">{s.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
      <Button size="lg" className="mt-8" onClick={onCreate}>
        <Plus className="size-4" aria-hidden />
        {t("cases.new")}
      </Button>
    </section>
  );
}
