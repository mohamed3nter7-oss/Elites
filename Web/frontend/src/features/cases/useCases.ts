import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { CASE_COLUMNS, type CaseListRow, type CaseRow, type CaseStage, type CaseStatus } from "@/lib/types";

export const casesKey = ["cases"] as const;
export const caseKey = (id: string) => ["case", id] as const;

/** All of the lawyer's cases with their file count. RLS limits rows to the owner (FR-A3). */
export function useCases() {
  return useQuery({
    queryKey: casesKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cases")
        .select(`${CASE_COLUMNS}, case_documents(count)`)
        .is("case_documents.deleted_at", null)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return data as unknown as CaseListRow[];
    },
  });
}

export function useCase(id: string | undefined) {
  return useQuery({
    queryKey: caseKey(id ?? ""),
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from("cases").select(CASE_COLUMNS).eq("id", id!).maybeSingle();
      if (error) throw error;
      return data as CaseRow | null;
    },
  });
}

export interface CaseInput {
  title: string;
  case_number: string | null;
  court: string | null;
  description: string | null;
}

/** What the browser may change on its own case (column grants in the database). */
export type CasePatch = Partial<CaseInput> & {
  status?: CaseStatus;
  stage?: CaseStage;
  next_hearing_date?: string | null;
};

export function useCreateCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CaseInput) => {
      // owner_id defaults to auth.uid() in the database; the browser cannot set it.
      const { data, error } = await supabase.from("cases").insert(input).select(CASE_COLUMNS).single();
      if (error) throw error;
      return data as CaseRow;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: casesKey }),
  });
}

export function useUpdateCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: CasePatch }) => {
      const { data, error } = await supabase.from("cases").update(patch).eq("id", id).select(CASE_COLUMNS).single();
      if (error) throw error;
      return data as CaseRow;
    },
    onSuccess: (row) => {
      qc.setQueryData(caseKey(row.id), row);
      void qc.invalidateQueries({ queryKey: casesKey });
    },
  });
}

/** Deletes the case for good through the API (files in storage included). */
export function useDeleteCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ case_id: string }>(`/api/cases/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      qc.setQueryData<CaseListRow[]>(casesKey, (old) => old?.filter((c) => c.id !== id));
      qc.removeQueries({ queryKey: caseKey(id) });
      void qc.invalidateQueries({ queryKey: casesKey });
    },
  });
}
