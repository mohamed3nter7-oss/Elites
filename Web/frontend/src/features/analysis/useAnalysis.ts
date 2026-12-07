import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
  ANALYSIS_COLUMNS,
  LEGAL_SOURCE_COLUMNS,
  RUN_HISTORY_COLUMNS,
  type AnalysisItem,
  type LegalSource,
  type RunHistoryRow,
} from "@/lib/types";
import { resultsKey } from "@/features/runs/useCaseRuns";

/** The items of one analysis run (S-11), in section and model order. */
export function useAnalysisItems(caseId: string, runId: string | undefined) {
  return useQuery({
    queryKey: [...resultsKey(caseId, "analysis"), "items", runId],
    enabled: !!runId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("analysis_items")
        .select(ANALYSIS_COLUMNS)
        .eq("run_id", runId!)
        .order("section")
        .order("ordinal");
      if (error) throw error;
      return data as AnalysisItem[];
    },
  });
}

/** One run as History records it: exact files, counts, params, model and prompt version. */
export function useRunHistoryRow(runId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-history-row", runId],
    enabled: !!runId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("run_history")
        .select(RUN_HISTORY_COLUMNS)
        .eq("run_id", runId!)
        .maybeSingle();
      if (error) throw error;
      return data as RunHistoryRow | null;
    },
  });
}

/** Library records by id (the legal sources a run was frozen with). */
export function useLegalSourcesByIds(ids: string[] | undefined) {
  const key = (ids ?? []).slice().sort().join(",");
  return useQuery({
    queryKey: ["legal-sources", key],
    enabled: !!ids && ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("legal_sources").select(LEGAL_SOURCE_COLUMNS).in("id", ids!);
      if (error) throw error;
      return data as LegalSource[];
    },
  });
}
