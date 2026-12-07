import { Archive, ArchiveRestore, CalendarDays, FileText, Flag, Hash, Landmark, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate, formatNumber } from "@/lib/format";
import type { CaseListRow } from "@/lib/types";
import { cn } from "@/lib/utils";
import { HearingChip, STAGE_STYLE, StageBadge } from "./CaseStage";

interface Props {
  row: CaseListRow;
  onEdit: (row: CaseListRow) => void;
  onToggleArchive: (row: CaseListRow) => void;
  onDelete: (row: CaseListRow) => void;
  onChangeStage: (row: CaseListRow) => void;
  /** Position in the grid, used to stagger the entrance. */
  index?: number;
}

export function CaseCard({ row, onEdit, onToggleArchive, onDelete, onChangeStage, index = 0 }: Props) {
  const { t } = useTranslation();
  const fileCount = row.case_documents?.[0]?.count ?? 0;
  const archived = row.status === "archived";

  return (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card p-5 shadow-xs transition-all animate-in fade-in slide-in-from-bottom-3 fill-mode-backwards duration-500 motion-reduce:animate-none hover:-translate-y-1 hover:border-primary/25 hover:shadow-lg active:translate-y-0 active:shadow-sm focus-within:ring-2 focus-within:ring-ring">
      {/* Stage colour runs along the card's leading edge. */}
      <span aria-hidden className={cn("absolute inset-y-0 start-0 w-1", STAGE_STYLE[row.stage].bar, archived && "opacity-40")} />
      <div className="mb-3 flex items-center gap-2">
        <StageBadge stage={row.stage} />
        {archived && (
          <Badge variant="secondary" className="shrink-0">
            {t("cases.archivedBadge")}
          </Badge>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative z-10 -me-2 ms-auto size-8 shrink-0 text-muted-foreground"
              aria-label={t("cases.actions")}
            >
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onChangeStage(row)}>
              <Flag className="size-4" aria-hidden />
              {t("stage.change")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onEdit(row)}>
              <Pencil className="size-4" aria-hidden />
              {t("common.edit")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onToggleArchive(row)}>
              {archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
              {archived ? t("common.unarchive") : t("common.archive")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(row)}>
              <Trash2 className="size-4" aria-hidden />
              {t("cases.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <h3 className="text-base leading-snug font-semibold">
        {/* The whole card is clickable through this stretched link. */}
        <Link
          to={`/cases/${row.id}/files`}
          className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
        >
          <span className="line-clamp-2" dir="auto">{row.title}</span>
        </Link>
      </h3>

      <dl className="mt-3 space-y-1.5 text-sm text-muted-foreground">
        {row.case_number && (
          <div className="flex items-center gap-2">
            <Hash className="size-4 shrink-0" aria-hidden />
            <dt className="sr-only">{t("cases.form.caseNumberLabel")}</dt>
            <dd className="truncate">{row.case_number}</dd>
          </div>
        )}
        {row.court && (
          <div className="flex items-center gap-2">
            <Landmark className="size-4 shrink-0" aria-hidden />
            <dt className="sr-only">{t("cases.form.courtLabel")}</dt>
            <dd className="truncate">{row.court}</dd>
          </div>
        )}
      </dl>

      {row.next_hearing_date && row.stage !== "finished" && (
        <HearingChip date={row.next_hearing_date} className="mt-3" />
      )}

      {/* Footer sits on the bottom edge so cards in a row line up. */}
      <div aria-hidden className="min-h-4 flex-1" />
      <div className="flex items-center gap-4 border-t pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <FileText className="size-3.5" aria-hidden />
          {t("cases.files", { n: formatNumber(fileCount) })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="size-3.5" aria-hidden />
          {t("cases.created", { date: formatDate(row.created_at) })}
        </span>
      </div>
    </article>
  );
}
