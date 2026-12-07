import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/lib/supabase";
import { CHAT_COLUMNS, CITATION_COLUMNS, type ChatMessage, type Citation, type RunDocumentRef } from "@/lib/types";
import { groupCitations } from "@/features/review/citations";
import { resultsKey } from "@/features/runs/useCaseRuns";

const askKey = (caseId: string) => resultsKey(caseId, "ask");
export const messagesKey = (caseId: string) => [...askKey(caseId), "messages"] as const;

/** The saved Q&A of the case (FR-J4), oldest first. */
export function useChatMessages(caseId: string) {
  return useQuery({
    queryKey: messagesKey(caseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chat_messages")
        .select(CHAT_COLUMNS)
        .eq("case_id", caseId)
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) throw error;
      return data as ChatMessage[];
    },
  });
}

/** Citations of the answers, grouped by message. */
export function useAnswerCitations(caseId: string, answerIds: string[]) {
  const key = answerIds.join(",");
  const query = useQuery({
    queryKey: [...askKey(caseId), "citations", key],
    enabled: answerIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("citations")
        .select(CITATION_COLUMNS)
        .in("chat_message_id", answerIds)
        .order("page_number", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data as Citation[];
    },
  });
  const byOwner = useMemo(() => groupCitations(query.data ?? []), [query.data]);
  return { ...query, byOwner };
}

/** The exact files each question used, by run. */
export function useAskRunFiles(caseId: string, runIds: string[]) {
  const key = runIds.join(",");
  return useQuery({
    queryKey: [...askKey(caseId), "files", key],
    enabled: runIds.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from("run_history").select("run_id, documents").in("run_id", runIds);
      if (error) throw error;
      const map = new Map<string, RunDocumentRef[]>();
      for (const row of data as { run_id: string; documents: RunDocumentRef[] | null }[]) {
        map.set(row.run_id, (row.documents ?? []).filter(Boolean));
      }
      return map;
    },
  });
}
