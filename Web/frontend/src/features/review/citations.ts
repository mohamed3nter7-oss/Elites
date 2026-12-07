import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { supabase } from "@/lib/supabase";
import { CITATION_COLUMNS, type Citation, type ReviewFlag, type ReviewStatus, type TaskType } from "@/lib/types";
import { resultsKey } from "@/features/runs/useCaseRuns";

/** All citations a run wrote, grouped by the claim or event they support. */
export function useRunCitations(caseId: string, task: TaskType, runId: string | undefined) {
  const query = useQuery({
    queryKey: [...resultsKey(caseId, task), "citations", runId],
    enabled: !!runId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("citations")
        .select(CITATION_COLUMNS)
        .eq("run_id", runId!)
        .order("page_number", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data as Citation[];
    },
  });

  const byOwner = useMemo(() => groupCitations(query.data ?? []), [query.data]);
  return { ...query, byOwner };
}

export function groupCitations(list: Citation[]) {
  const map = new Map<string, Citation[]>();
  for (const c of list) {
    const owner = c.summary_claim_id ?? c.event_id ?? c.analysis_item_id ?? c.chat_message_id;
    if (!owner) continue;
    const arr = map.get(owner);
    if (arr) arr.push(c);
    else map.set(owner, [c]);
  }
  return map;
}

/** Opens S-08 for a document citation by putting it in the URL (?doc=&page=&cite=). */
export function useOpenSource() {
  const [, setParams] = useSearchParams();
  return useCallback(
    (c: { id?: string; document_id: string | null; page_number: number | null }) => {
      if (!c.document_id) return;
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("doc", c.document_id!);
          next.set("page", String(c.page_number ?? 1));
          if (c.id) next.set("cite", c.id);
          else next.delete("cite");
          return next;
        },
        { preventScrollReset: true },
      );
    },
    [setParams],
  );
}

const CITATION_FLAGS: ReviewFlag[] = ["no_citation", "invalid_citation"];

/** FR-F2: a statement without a valid citation is shown as Unsupported. */
export function isUnsupported(flags: ReviewFlag[], citations: Citation[] | undefined) {
  return flags.some((f) => CITATION_FLAGS.includes(f)) || !citations || citations.length === 0;
}

/** Flags other than the citation ones, which are folded into the Unsupported badge. */
export function sourceFlags(flags: ReviewFlag[]) {
  return flags.filter((f) => !CITATION_FLAGS.includes(f));
}

/** Where an item goes back to when the lawyer restores a rejected one. */
export function restoredStatus(flags: ReviewFlag[]): ReviewStatus {
  return flags.length > 0 ? "needs_review" : "ai_extracted";
}
