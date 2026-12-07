import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { DOCUMENT_COLUMNS, type CaseDocument } from "@/lib/types";
import { casesKey } from "@/features/cases/useCases";

export const documentsKey = (caseId: string) => ["case-documents", caseId] as const;

/** Query options shared by the Files tab and the file checklist. */
export function documentsQuery(caseId: string) {
  return {
    queryKey: documentsKey(caseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("case_documents")
        .select(DOCUMENT_COLUMNS)
        .eq("case_id", caseId)
        .is("deleted_at", null)
        .order("uploaded_at", { ascending: false });
      if (error) throw error;
      return data as CaseDocument[];
    },
  };
}

/**
 * The case's files, kept live through Supabase Realtime on case_documents (AD-04).
 * If the Realtime channel is not connected, active files are polled as a fallback.
 */
export function useCaseDocuments(caseId: string) {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);

  const query = useQuery({
    ...documentsQuery(caseId),
    refetchInterval: (q) => {
      const active = (q.state.data ?? []).some((d) => d.status === "pending" || d.status === "processing");
      return active && !live ? 10_000 : false;
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel(`case-documents:${caseId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "case_documents", filter: `case_id=eq.${caseId}` },
        (payload) => {
          const deleted = payload.eventType === "UPDATE" && Boolean((payload.new as { deleted_at?: string }).deleted_at);
          if (payload.eventType === "UPDATE" && !deleted) {
            const row = payload.new as Partial<CaseDocument> & { id: string };
            qc.setQueryData<CaseDocument[]>(documentsKey(caseId), (old) =>
              old?.map((d) => (d.id === row.id ? { ...d, ...pick(row) } : d)),
            );
          } else {
            void qc.invalidateQueries({ queryKey: documentsKey(caseId) });
            void qc.invalidateQueries({ queryKey: casesKey });
          }
        },
      )
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    // Realtime subscriptions are cleaned up when the screen closes (Architecture §8 checklist).
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [caseId, qc]);

  return query;
}

// Realtime sends the full row; keep only the columns the browser is meant to use.
function pick(row: Partial<CaseDocument>): Partial<CaseDocument> {
  const keys = DOCUMENT_COLUMNS.split(",").map((k) => k.trim()) as (keyof CaseDocument)[];
  const out: Partial<CaseDocument> = {};
  for (const k of keys) if (k in row) (out as Record<string, unknown>)[k] = row[k];
  return out;
}

/** Removes a file from the case (original deleted from storage; past results are kept). */
export function useDeleteDocument(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ document_id: string }>(`/api/documents/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      qc.setQueryData<CaseDocument[]>(documentsKey(caseId), (old) => old?.filter((d) => d.id !== id));
      void qc.invalidateQueries({ queryKey: documentsKey(caseId) });
      void qc.invalidateQueries({ queryKey: casesKey });
    },
  });
}
