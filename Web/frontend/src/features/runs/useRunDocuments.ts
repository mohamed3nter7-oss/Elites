import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { RunDocumentRef } from "@/lib/types";

/** The exact files a run used (frozen at creation, FR-C2), from the run_history view. */
export function useRunDocuments(runId: string | undefined) {
  return useQuery({
    queryKey: ["run-history-docs", runId],
    enabled: !!runId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from("run_history").select("documents").eq("run_id", runId!).maybeSingle();
      if (error) throw error;
      return ((data?.documents as RunDocumentRef[] | null) ?? []).filter(Boolean);
    },
  });
}
