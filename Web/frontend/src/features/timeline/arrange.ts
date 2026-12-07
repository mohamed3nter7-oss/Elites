import type { CaseEvent, EventType } from "@/lib/types";

export interface TimelineFilters {
  type: EventType | "all";
  flaggedOnly: boolean;
  showRejected: boolean;
}

export interface EventNode {
  event: CaseEvent;
  /** Detention renewals linked to this order (FR-E6), oldest first. */
  children: CaseEvent[];
}

export type TimelineItem =
  | { kind: "event"; node: EventNode; date: string | null }
  | { kind: "conflict"; group: string; nodes: EventNode[]; date: string | null };

export interface Arranged {
  dated: TimelineItem[];
  undated: TimelineItem[];
  shown: number;
  hiddenRejected: number;
}

const byDate = (a: CaseEvent, b: CaseEvent) => (a.date_start ?? "9999").localeCompare(b.date_start ?? "9999");

/**
 * Orders the events for S-07 (UF-06): date order with an unknown-date group at the end,
 * renewals nested under their detention order, and events of one conflict group kept
 * together (side by side, never merged — FR-E3).
 */
export function arrangeTimeline(
  events: CaseEvent[],
  filters: TimelineFilters,
  isFlagged: (e: CaseEvent) => boolean,
): Arranged {
  const passes = (e: CaseEvent) =>
    (filters.showRejected || e.review_status !== "rejected") &&
    (filters.type === "all" || e.event_type === filters.type) &&
    (!filters.flaggedOnly || isFlagged(e));

  const ids = new Set(events.map((e) => e.id));
  const childrenOf = new Map<string, CaseEvent[]>();
  for (const e of events) {
    if (!e.parent_event_id || !ids.has(e.parent_event_id)) continue;
    const list = childrenOf.get(e.parent_event_id);
    if (list) list.push(e);
    else childrenOf.set(e.parent_event_id, [e]);
  }
  const parentById = new Map(events.map((e) => [e.id, e]));

  // A child sits under its parent when the parent is shown; otherwise it stands alone.
  const topLevel = events.filter((e) => {
    if (!passes(e)) return false;
    const parent = e.parent_event_id ? parentById.get(e.parent_event_id) : undefined;
    return !parent || !passes(parent);
  });

  const node = (e: CaseEvent): EventNode => ({
    event: e,
    children: (childrenOf.get(e.id) ?? []).filter(passes).sort(byDate),
  });

  const items: TimelineItem[] = [];
  const groups = new Map<string, CaseEvent[]>();
  for (const e of topLevel) {
    if (!e.conflict_group) continue;
    const list = groups.get(e.conflict_group);
    if (list) list.push(e);
    else groups.set(e.conflict_group, [e]);
  }
  const placed = new Set<string>();
  for (const e of topLevel) {
    if (placed.has(e.id)) continue;
    const group = e.conflict_group ? groups.get(e.conflict_group) : undefined;
    if (group && group.length > 1) {
      const sorted = [...group].sort(byDate);
      sorted.forEach((g) => placed.add(g.id));
      items.push({
        kind: "conflict",
        group: e.conflict_group!,
        nodes: sorted.map(node),
        date: sorted.find((g) => g.date_start)?.date_start ?? null,
      });
    } else {
      placed.add(e.id);
      items.push({ kind: "event", node: node(e), date: e.date_start });
    }
  }

  const dated = items.filter((i) => i.date).sort((a, b) => a.date!.localeCompare(b.date!));
  const undated = items.filter((i) => !i.date);
  let shown = 0;
  for (const i of items) {
    const nodes = i.kind === "event" ? [i.node] : i.nodes;
    for (const n of nodes) shown += 1 + n.children.length;
  }
  const hiddenRejected = filters.showRejected ? 0 : events.filter((e) => e.review_status === "rejected").length;
  return { dated, undated, shown, hiddenRejected };
}
