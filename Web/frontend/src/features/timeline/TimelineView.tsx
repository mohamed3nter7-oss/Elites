import {
  Ban,
  Check,
  ChevronDown,
  CircleDot,
  FileText,
  Forward,
  Gavel,
  GitCompareArrows,
  HelpCircle,
  Lock,
  MessagesSquare,
  Microscope,
  RefreshCw,
  Search,
  Siren,
  Undo2,
  UserRoundX,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatCalendarDate, formatDateRange, formatNumber } from "@/lib/format";
import type { CaseEvent, Citation, EventType, ReviewStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isUnsupported, restoredStatus } from "@/features/review/citations";
import { CitationChips, ReviewFlags, ReviewStatusBadge } from "@/features/review/ReviewBits";
import { arrangeTimeline, type EventNode, type TimelineFilters, type TimelineItem } from "./arrange";

export const EVENT_TYPES: EventType[] = [
  "incident",
  "arrest",
  "search",
  "police_report",
  "prosecution_interrogation",
  "detention_order",
  "detention_renewal",
  "referral",
  "hearing",
  "forensic_report",
  "other",
];

const TYPE_ICON: Record<EventType, LucideIcon> = {
  incident: Siren,
  arrest: UserRoundX,
  search: Search,
  police_report: FileText,
  prosecution_interrogation: MessagesSquare,
  detention_order: Lock,
  detention_renewal: RefreshCw,
  referral: Forward,
  hearing: Gavel,
  forensic_report: Microscope,
  other: CircleDot,
};

export interface TimelineViewProps {
  events: CaseEvent[];
  citations: Map<string, Citation[]>;
  readOnly: boolean;
  onSetStatus: (event: CaseEvent, status: ReviewStatus) => void;
}

/** S-07: all events at once, in date order, with flags, conflicts and linked detentions. */
export function TimelineView({ events, citations, readOnly, onSetStatus }: TimelineViewProps) {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<TimelineFilters>({ type: "all", flaggedOnly: false, showRejected: false });

  const isFlagged = useMemo(
    () => (e: CaseEvent) =>
      e.review_status === "needs_review" || e.review_flags.length > 0 || isUnsupported(e.review_flags, citations.get(e.id)),
    [citations],
  );
  const arranged = useMemo(() => arrangeTimeline(events, filters, isFlagged), [events, filters, isFlagged]);
  const presentTypes = EVENT_TYPES.filter((type) => events.some((e) => e.event_type === type));
  const filtered = filters.type !== "all" || filters.flaggedOnly;

  return (
    <div className="space-y-5">
      <p className="rounded-xl border border-brass/40 bg-brass/10 px-4 py-2.5 text-sm">{t("timeline.reviewModel")}</p>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border bg-card px-4 py-3">
        <Select value={filters.type} onValueChange={(v) => setFilters((f) => ({ ...f, type: v as TimelineFilters["type"] }))}>
          <SelectTrigger className="min-w-44" aria-label={t("timeline.type")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("timeline.allTypes")}</SelectItem>
            {presentTypes.map((type) => (
              <SelectItem key={type} value={type}>
                {t(`timeline.types.${type}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Switch
            checked={filters.flaggedOnly}
            onCheckedChange={(v) => setFilters((f) => ({ ...f, flaggedOnly: v }))}
          />
          {t("timeline.flaggedOnly")}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Switch
            checked={filters.showRejected}
            onCheckedChange={(v) => setFilters((f) => ({ ...f, showRejected: v }))}
          />
          {t("timeline.showRejected")}
        </label>
        <span className="ms-auto text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {[
            t("timeline.count", { count: arranged.shown, n: formatNumber(arranged.shown) }),
            arranged.hiddenRejected > 0 ? t("timeline.hiddenRejected", { n: formatNumber(arranged.hiddenRejected) }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>

      {arranged.shown === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          <p>{t("timeline.noMatch")}</p>
          {filtered && (
            <Button variant="outline" size="sm" onClick={() => setFilters((f) => ({ ...f, type: "all", flaggedOnly: false }))}>
              {t("timeline.clearFilters")}
            </Button>
          )}
        </div>
      ) : (
        <>
          {arranged.dated.length > 0 && (
            <ol className="relative">
              {arranged.dated.map((item) => (
                <TimelineRow
                  key={item.kind === "event" ? item.node.event.id : item.group}
                  item={item}
                  citations={citations}
                  readOnly={readOnly}
                  onSetStatus={onSetStatus}
                />
              ))}
            </ol>
          )}

          {arranged.undated.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 pt-2">
                <HelpCircle className="size-5 text-muted-foreground" aria-hidden />
                <h3 className="font-bold">{t("timeline.unknownDate")}</h3>
                <span className="text-sm text-muted-foreground">— {t("timeline.unknownDateHint")}</span>
              </div>
              <ol className="relative">
                {arranged.undated.map((item) => (
                  <TimelineRow
                    key={item.kind === "event" ? item.node.event.id : item.group}
                    item={item}
                    citations={citations}
                    readOnly={readOnly}
                    onSetStatus={onSetStatus}
                    undated
                  />
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function DateLabel({ event, compact }: { event: CaseEvent; compact?: boolean }) {
  const { t } = useTranslation();
  if (!event.date_start) {
    return <span className="text-sm text-muted-foreground">{t("timeline.precision.unknown")}</span>;
  }
  const precision = event.date_precision;
  const hint = precision !== "exact" ? t(`timeline.precision.${precision}`) : "";
  return (
    <span className={cn("block", compact ? "text-sm" : "")}>
      <span className="font-semibold">
        {precision === "approximate" && "≈ "}
        {formatDateRange(event.date_start, event.date_end, precision)}
      </span>
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </span>
  );
}

function TimelineRow({
  item,
  citations,
  readOnly,
  onSetStatus,
  undated,
}: {
  item: TimelineItem;
  citations: Map<string, Citation[]>;
  readOnly: boolean;
  onSetStatus: TimelineViewProps["onSetStatus"];
  undated?: boolean;
}) {
  const { t } = useTranslation();
  const lead = item.kind === "event" ? item.node.event : item.nodes[0].event;
  const conflict = item.kind === "conflict";
  const Icon = conflict ? GitCompareArrows : TYPE_ICON[lead.event_type] ?? CircleDot;

  return (
    <li className="group/row relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0 sm:grid-cols-[8.5rem_2.25rem_minmax(0,1fr)]">
      {/* Date column (desktop) */}
      <div className="hidden pt-2.5 text-end sm:block">
        {!undated && (conflict ? <ConflictDate nodes={item.nodes} /> : <DateLabel event={lead} />)}
      </div>

      {/* Rail and marker */}
      <div className="relative flex justify-center">
        <span aria-hidden className="absolute inset-y-0 w-px bg-border group-last/row:bottom-auto group-last/row:h-6" />
        <span
          className={cn(
            "relative z-10 mt-1.5 grid size-9 place-items-center rounded-full border-2 bg-card",
            conflict
              ? "border-status-review text-warn-ink"
              : lead.review_status === "confirmed"
                ? "border-status-ready text-status-ready"
                : "border-primary/30 text-primary",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
      </div>

      <div className="min-w-0">
        {/* Date (mobile) */}
        {!undated && (
          <div className="mb-1.5 sm:hidden">
            {conflict ? <ConflictDate nodes={item.nodes} /> : <DateLabel event={lead} compact />}
          </div>
        )}

        {conflict ? (
          <div className="rounded-2xl border-2 border-dashed border-status-review/50 bg-status-review/[0.06] p-3 sm:p-4">
            <p className="mb-1 flex items-center gap-2 text-sm font-bold text-warn-ink">
              <GitCompareArrows className="size-4" aria-hidden />
              {t("timeline.conflict")}
            </p>
            <p className="mb-3 text-xs text-muted-foreground">{t("timeline.conflictHint")}</p>
            <div className="grid gap-3 md:grid-cols-2">
              {item.nodes.map((n) => (
                <EventCard
                  key={n.event.id}
                  node={n}
                  citations={citations}
                  readOnly={readOnly}
                  onSetStatus={onSetStatus}
                  showDate
                />
              ))}
            </div>
          </div>
        ) : (
          <EventCard node={item.node} citations={citations} readOnly={readOnly} onSetStatus={onSetStatus} />
        )}
      </div>
    </li>
  );
}

function ConflictDate({ nodes }: { nodes: EventNode[] }) {
  const dated = nodes.map((n) => n.event).filter((e) => e.date_start);
  if (dated.length === 0) return null;
  return (
    <span className="block text-sm">
      {dated.map((e) => (
        <span key={e.id} className="block font-semibold text-warn-ink">
          {formatCalendarDate(e.date_start!, e.date_precision)}
        </span>
      ))}
    </span>
  );
}

function EventCard({
  node,
  citations,
  readOnly,
  onSetStatus,
  showDate,
}: {
  node: EventNode;
  citations: Map<string, Citation[]>;
  readOnly: boolean;
  onSetStatus: TimelineViewProps["onSetStatus"];
  showDate?: boolean;
}) {
  const { t } = useTranslation();
  const { event, children } = node;
  const [open, setOpen] = useState(true);
  const rejected = event.review_status === "rejected";
  const Icon = TYPE_ICON[event.event_type] ?? CircleDot;
  const cites = citations.get(event.id);

  return (
    <article
      className={cn(
        "rounded-2xl border bg-card p-4 transition-shadow hover:shadow-sm",
        rejected && "border-dashed bg-muted/40 opacity-70",
        event.review_status === "confirmed" && "border-status-ready/40",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-primary/[0.07] px-2 text-[11px] font-semibold text-primary">
          <Icon className="size-3" aria-hidden />
          {t(`timeline.types.${event.event_type}`)}
        </span>
        <ReviewStatusBadge status={event.review_status} />
        <ReviewFlags flags={event.review_flags} citations={cites} />
      </div>

      {showDate && (
        <div className="mt-2">
          <DateLabel event={event} compact />
        </div>
      )}

      <h4 className={cn("mt-2 font-bold leading-7", rejected && "line-through decoration-1")} dir="auto">
        {event.title}
      </h4>
      {event.description && (
        <p className="mt-1 text-sm leading-6 text-muted-foreground whitespace-pre-line" dir="auto">
          {event.description}
        </p>
      )}

      {(event.date_text || event.detention_days) && (
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {event.detention_days && (
            <span className="font-semibold text-foreground">
              {t("timeline.detentionDays", { count: event.detention_days, n: formatNumber(event.detention_days) })}
            </span>
          )}
          {event.date_text && <span dir="auto">{t("timeline.asWritten", { text: event.date_text })}</span>}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <CitationChips citations={cites} />
        {!readOnly && <EventActions event={event} onSetStatus={onSetStatus} />}
      </div>

      {children.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex items-center gap-1.5 text-sm font-semibold text-primary"
          >
            <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90 rtl:rotate-90")} aria-hidden />
            {t("timeline.renewals", { n: formatNumber(children.length) })}
          </button>
          {open && (
            <ol className="mt-3 space-y-2 border-s-2 border-primary/15 ps-4">
              {children.map((c) => (
                <RenewalItem key={c.id} event={c} citations={citations.get(c.id)} readOnly={readOnly} onSetStatus={onSetStatus} />
              ))}
            </ol>
          )}
        </div>
      )}
    </article>
  );
}

function RenewalItem({
  event,
  citations,
  readOnly,
  onSetStatus,
}: {
  event: CaseEvent;
  citations: Citation[] | undefined;
  readOnly: boolean;
  onSetStatus: TimelineViewProps["onSetStatus"];
}) {
  const { t } = useTranslation();
  const rejected = event.review_status === "rejected";
  return (
    <li className={cn("rounded-xl bg-secondary/40 p-3", rejected && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <DateLabel event={event} compact />
        {event.detention_days && (
          <span className="text-xs font-semibold">{t("timeline.detentionDays", { count: event.detention_days, n: formatNumber(event.detention_days) })}</span>
        )}
        <ReviewStatusBadge status={event.review_status} className="ms-auto" />
      </div>
      <p className={cn("mt-1 text-sm font-medium", rejected && "line-through decoration-1")} dir="auto">
        {event.title}
      </p>
      <ReviewFlags flags={event.review_flags} citations={citations} className="mt-1.5" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <CitationChips citations={citations} />
        {!readOnly && <EventActions event={event} onSetStatus={onSetStatus} compact />}
      </div>
    </li>
  );
}

function EventActions({
  event,
  onSetStatus,
  compact,
}: {
  event: CaseEvent;
  onSetStatus: TimelineViewProps["onSetStatus"];
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const size = compact ? "xs" : "sm";
  if (event.review_status === "rejected") {
    return (
      <Button size={size} variant="outline" onClick={() => onSetStatus(event, restoredStatus(event.review_flags))}>
        <Undo2 className="size-3.5" aria-hidden />
        {t("common.restore")}
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      {event.review_status === "confirmed" ? (
        <Button size={size} variant="ghost" onClick={() => onSetStatus(event, restoredStatus(event.review_flags))}>
          <Undo2 className="size-3.5" aria-hidden />
          {t("common.undo")}
        </Button>
      ) : (
        <Button
          size={size}
          variant="outline"
          className="border-status-ready/40 text-status-ready hover:bg-status-ready/10 hover:text-status-ready"
          onClick={() => onSetStatus(event, "confirmed")}
        >
          <Check className="size-3.5" aria-hidden />
          {t("common.confirm")}
        </Button>
      )}
      <Button
        size={size}
        variant="ghost"
        className="text-muted-foreground hover:bg-status-failed/10 hover:text-status-failed"
        onClick={() => onSetStatus(event, "rejected")}
      >
        <Ban className="size-3.5" aria-hidden />
        {t("common.reject")}
      </Button>
    </div>
  );
}
