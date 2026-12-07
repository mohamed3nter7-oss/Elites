import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { EVENT_COLUMNS, type CaseEvent, type ReviewStatus } from "@/lib/types";
import { resultsKey } from "@/features/runs/useCaseRuns";

const eventsKey = (caseId: string, runId: string | undefined) =>
  [...resultsKey(caseId, "timeline"), "events", runId] as const;

export function useTimelineEvents(caseId: string, runId: string | undefined) {
  return useQuery({
    queryKey: eventsKey(caseId, runId),
    enabled: !!runId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("case_events")
        .select(EVENT_COLUMNS)
        .eq("run_id", runId!)
        .order("date_start", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as CaseEvent[];
    },
  });
}

/** Confirm, reject or restore an event (review model B: optional, never forced). */
export function useSetEventStatus(caseId: string, runId: string | undefined) {
  const qc = useQueryClient();
  const key = eventsKey(caseId, runId);
  return useMutation({
    mutationFn: async ({ id, review_status }: { id: string; review_status: ReviewStatus }) => {
      const { error } = await supabase.from("case_events").update({ review_status }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, review_status }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<CaseEvent[]>(key);
      qc.setQueryData<CaseEvent[]>(key, (old) => old?.map((e) => (e.id === id ? { ...e, review_status } : e)));
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(key, ctx.before),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
