import { Archive, ArchiveRestore, ArrowLeft, CalendarDays, Flag, Hash, Landmark, Pencil, SearchX, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams } from "react-router";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { CaseRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ArchiveCaseDialog } from "@/features/cases/ArchiveCaseDialog";
import { CaseFormDialog } from "@/features/cases/CaseFormDialog";
import { HearingChip, StageBadge, StageDialog } from "@/features/cases/CaseStage";
import { useCase, useDeleteCase, useUpdateCase } from "@/features/cases/useCases";
import { useCaseRunsLive } from "@/features/runs/useCaseRuns";
import { LegalSourceCard } from "@/features/legal/LegalSourceCard";
import { SourceViewer } from "@/features/viewer/SourceViewer";
import { TABS } from "./tabs";

export interface WorkspaceContext {
  caseRow: CaseRow;
}

export function useWorkspace() {
  return useOutletContext<WorkspaceContext>();
}

export function CaseWorkspace() {
  const { caseId } = useParams();
  // Remount per case so live subscriptions and local state never leak between cases.
  return <CaseWorkspaceInner key={caseId} caseId={caseId!} />;
}

function CaseWorkspaceInner({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const { data: caseRow, isLoading } = useCase(caseId);
  useCaseRunsLive(caseId);
  const updateCase = useUpdateCase();
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const deleteCase = useDeleteCase();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!caseRow) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border bg-card p-12 text-center">
        <SearchX className="size-10 text-muted-foreground" aria-hidden />
        <p className="max-w-sm">{t("workspace.notFound")}</p>
        <Button asChild variant="outline">
          <Link to="/cases">{t("workspace.allCases")}</Link>
        </Button>
      </div>
    );
  }

  const archived = caseRow.status === "archived";

  function setArchived(value: boolean) {
    updateCase.mutate(
      { id: caseRow!.id, patch: { status: value ? "archived" : "active" } },
      {
        onSuccess: () => {
          toast.success(value ? t("cases.archivedToast") : t("cases.unarchivedToast"));
          setArchiveOpen(false);
        },
        onError: (err) => toast.error(errorText(t, err)),
      },
    );
  }

  function confirmDelete() {
    deleteCase.mutate(caseRow!.id, {
      onSuccess: () => {
        toast.success(t("cases.deletedToast"));
        navigate("/cases", { replace: true });
      },
      onError: (err) => toast.error(errorText(t, err)),
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to="/cases"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {t("workspace.allCases")}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold break-words sm:text-3xl">{caseRow.title}</h1>
              <button
                type="button"
                onClick={() => setStageOpen(true)}
                className="rounded-full outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t("stage.change")}
              >
                <StageBadge stage={caseRow.stage} />
              </button>
              {archived && <Badge variant="secondary">{t("cases.archivedBadge")}</Badge>}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              {caseRow.case_number && (
                <span className="inline-flex items-center gap-1.5">
                  <Hash className="size-4" aria-hidden />
                  {caseRow.case_number}
                </span>
              )}
              {caseRow.court && (
                <span className="inline-flex items-center gap-1.5">
                  <Landmark className="size-4" aria-hidden />
                  {caseRow.court}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4" aria-hidden />
                {t("cases.created", { date: formatDate(caseRow.created_at) })}
              </span>
              {caseRow.next_hearing_date && caseRow.stage !== "finished" && (
                <HearingChip date={caseRow.next_hearing_date} className="text-sm" />
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" onClick={() => setStageOpen(true)}>
              <Flag className="size-4" aria-hidden />
              {t("stage.change")}
            </Button>
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil className="size-4" aria-hidden />
              {t("common.edit")}
            </Button>
            {archived ? (
              <Button variant="outline" onClick={() => setArchived(false)} disabled={updateCase.isPending}>
                <ArchiveRestore className="size-4" aria-hidden />
                {t("common.unarchive")}
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setArchiveOpen(true)}>
                <Archive className="size-4" aria-hidden />
                {t("common.archive")}
              </Button>
            )}
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="size-4" aria-hidden />
              <span className="sr-only sm:not-sr-only">{t("common.delete")}</span>
            </Button>
          </div>
        </div>
      </div>

      {archived && (
        <Alert className="border-status-review/40 bg-status-review/10">
          <Archive className="size-4" aria-hidden />
          <AlertDescription className="text-foreground">{t("workspace.archivedBanner")}</AlertDescription>
        </Alert>
      )}

      <nav
        aria-label={t("workspace.tabs.files")}
        className="-mx-4 overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
      >
        <ul className="flex min-w-max gap-1">
          {TABS.map(({ key, icon: Icon }) => (
            <li key={key}>
              <NavLink
                to={key}
                className={({ isActive }) =>
                  cn(
                    "relative inline-flex h-11 items-center gap-2 rounded-t-lg px-3.5 text-sm font-medium transition-colors",
                    "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full",
                    isActive
                      ? "text-foreground after:bg-primary"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                  )
                }
              >
                <Icon className="size-4" aria-hidden />
                {t(`workspace.tabs.${key}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* Each tab fades in when opened. */}
      <div key={pathname} className="animate-in fade-in slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
        <Outlet context={{ caseRow } satisfies WorkspaceContext} />
      </div>
      <StageDialog caseRow={caseRow} open={stageOpen} onOpenChange={setStageOpen} />
      <ConfirmDeleteDialog
        open={deleteOpen}
        busy={deleteCase.isPending}
        onOpenChange={setDeleteOpen}
        onConfirm={confirmDelete}
        title={t("cases.deleteTitle", { title: caseRow.title })}
        body={
          <>
            <p>{t("cases.deleteBody")}</p>
            <p className="font-medium text-foreground">{t("common.cannotUndo")}</p>
          </>
        }
        confirmLabel={t("cases.delete")}
      />

      <SourceViewer caseId={caseRow.id} />
      <LegalSourceCard />

      <CaseFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        initial={caseRow}
        busy={updateCase.isPending}
        onSubmit={(input) =>
          updateCase.mutate(
            { id: caseRow.id, patch: input },
            {
              onSuccess: () => {
                toast.success(t("cases.savedToast"));
                setEditOpen(false);
              },
              onError: (err) => toast.error(errorText(t, err)),
            },
          )
        }
      />
      <ArchiveCaseDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        busy={updateCase.isPending}
        onConfirm={() => setArchived(true)}
      />
    </div>
  );
}
