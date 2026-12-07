import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/lib/supabase";
import {
  CLAIM_COLUMNS,
  SUMMARY_COLUMNS,
  type CaseSummary,
  type ReviewStatus,
  type SummaryClaim,
} from "@/lib/types";
import { resultsKey } from "@/features/runs/useCaseRuns";

const versionsKey = (caseId: string) => [...resultsKey(caseId, "summary"), "versions"] as const;
const claimsKey = (caseId: string, summaryId: string | undefined) =>
  [...resultsKey(caseId, "summary"), "claims", summaryId] as const;

/**
 * Summary versions of the case, newest first. Only versions whose run succeeded are
 * shown: a failed attempt may have left partial rows that a retry will replace.
 */
export function useSummaryVersions(caseId: string, succeededRunIds: string[]) {
  const query = useQuery({
    queryKey: versionsKey(caseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("case_summaries")
        .select(SUMMARY_COLUMNS)
        .eq("case_id", caseId)
        .order("version", { ascending: false });
      if (error) throw error;
      return data as CaseSummary[];
    },
  });
  const key = succeededRunIds.join(",");
  const versions = useMemo(() => {
    const ok = new Set(key ? key.split(",") : []);
    return (query.data ?? []).filter((s) => ok.has(s.run_id));
  }, [query.data, key]);
  return { ...query, versions };
}

export function useSummaryClaims(caseId: string, summaryId: string | undefined) {
  return useQuery({
    queryKey: claimsKey(caseId, summaryId),
    enabled: !!summaryId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("summary_claims")
        .select(CLAIM_COLUMNS)
        .eq("summary_id", summaryId!)
        .order("section")
        .order("ordinal");
      if (error) throw error;
      return data as SummaryClaim[];
    },
  });
}

/** The lawyer's own overview; null goes back to the AI text, which is never changed (FR-D3). */
export function useSaveOverview(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, edited_overview }: { id: string; edited_overview: string | null }) => {
      const { error } = await supabase.from("case_summaries").update({ edited_overview }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, edited_overview }) => {
      await qc.cancelQueries({ queryKey: versionsKey(caseId) });
      const before = qc.getQueryData<CaseSummary[]>(versionsKey(caseId));
      qc.setQueryData<CaseSummary[]>(versionsKey(caseId), (old) =>
        old?.map((s) => (s.id === id ? { ...s, edited_overview } : s)),
      );
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(versionsKey(caseId), ctx.before),
    onSettled: () => qc.invalidateQueries({ queryKey: versionsKey(caseId) }),
  });
}

export function useSaveClaim(caseId: string, summaryId: string | undefined) {
  const qc = useQueryClient();
  const key = claimsKey(caseId, summaryId);
  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: { edited_text?: string | null; review_status?: ReviewStatus };
    }) => {
      const { error } = await supabase.from("summary_claims").update(patch).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<SummaryClaim[]>(key);
      qc.setQueryData<SummaryClaim[]>(key, (old) => old?.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(key, ctx.before),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
