import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import {
  CANDIDATE_COLUMNS,
  LEGAL_FILE_COLUMNS,
  LEGAL_SOURCE_COLUMNS,
  type ArticleMatch,
  type LegalCandidate,
  type LegalSource,
} from "@/lib/types";
import { resultsKey } from "@/features/runs/useCaseRuns";

const legalKey = (caseId: string) => resultsKey(caseId, "retrieval");
export const candidatesKey = (caseId: string, runId: string | undefined) =>
  [...legalKey(caseId), "candidates", runId] as const;
export const acceptedKey = (caseId: string) => [...legalKey(caseId), "accepted"] as const;

/** The candidates one retrieval run returned (S-10), best first. */
export function useCandidates(caseId: string, runId: string | undefined) {
  return useQuery({
    queryKey: candidatesKey(caseId, runId),
    enabled: !!runId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("run_legal_candidates")
        .select(CANDIDATE_COLUMNS)
        .eq("run_id", runId!)
        .order("rank", { ascending: true });
      if (error) throw error;
      return data as unknown as LegalCandidate[];
    },
  });
}

/** Accept or un-accept one candidate (FR-G5). Only `accepted` is writable from the browser. */
export function useSetAccepted(caseId: string, runId: string | undefined) {
  const qc = useQueryClient();
  const key = candidatesKey(caseId, runId);
  return useMutation({
    mutationFn: async ({ id, accepted }: { id: string; accepted: boolean }) => {
      const { error } = await supabase.from("run_legal_candidates").update({ accepted }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, accepted }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<LegalCandidate[]>(key);
      qc.setQueryData<LegalCandidate[]>(key, (old) =>
        old?.map((c) => (c.id === id ? { ...c, accepted, decided_at: new Date().toISOString() } : c)),
      );
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && qc.setQueryData(key, ctx.before),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: acceptedKey(caseId) });
    },
  });
}

export interface AcceptedSource {
  legal_source_id: string;
  decided_at: string | null;
  legal_sources: LegalSource | null;
}

/**
 * Every source the lawyer accepted in any retrieval of the case, once each (newest
 * decision first). These are the only sources an analysis or a question may use (FR-G6).
 */
export function useAcceptedSources(caseId: string, enabled = true) {
  return useQuery({
    queryKey: acceptedKey(caseId),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("run_legal_candidates")
        .select(`legal_source_id, decided_at, legal_sources(${LEGAL_SOURCE_COLUMNS})`)
        .eq("case_id", caseId)
        .eq("accepted", true)
        .order("decided_at", { ascending: false, nullsFirst: false });
      if (error) throw error;
      const seen = new Set<string>();
      const out: AcceptedSource[] = [];
      for (const row of data as unknown as AcceptedSource[]) {
        // A source taken out of the library (not searchable any more) cannot be used.
        if (!row.legal_sources || seen.has(row.legal_source_id)) continue;
        seen.add(row.legal_source_id);
        out.push(row);
      }
      return out;
    },
  });
}

/** One library record for the source card (S-09): the source and its library file. */
export function useLegalSource(id: string | null) {
  return useQuery({
    queryKey: ["legal-source", id],
    enabled: !!id,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("legal_sources")
        .select(`${LEGAL_SOURCE_COLUMNS}, legal_source_files(${LEGAL_FILE_COLUMNS})`)
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as LegalSource | null;
    },
  });
}

export interface ArticleQuery {
  law_number: string;
  law_year: number;
  article: string;
}

/** Exact article look-up (FR-G8) through the API: found with the text, or a clear not found. */
export function useArticleLookup(q: ArticleQuery | null) {
  return useQuery({
    queryKey: ["legal-article", q?.law_number, q?.law_year, q?.article],
    enabled: !!q,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => {
      const params = new URLSearchParams({
        law_number: q!.law_number,
        law_year: String(q!.law_year),
        article: q!.article,
      });
      return apiFetch<{ found: boolean; articles: ArticleMatch[] }>(`/api/legal/article?${params}`);
    },
  });
}
