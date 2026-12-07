import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { ACTIVE_RUN_STATUSES, RUN_COLUMNS, type RunRow, type TaskType } from "@/lib/types";

export const runsKey = (caseId: string) => ["runs", caseId] as const;
/** Everything a task's tab shows for a case; invalidated when one of its runs succeeds. */
export const resultsKey = (caseId: string, task: TaskType) => ["results", caseId, task] as const;

function runsQuery(caseId: string) {
  return {
    queryKey: runsKey(caseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("runs")
        .select(RUN_COLUMNS)
        .eq("case_id", caseId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as RunRow[];
    },
  };
}

/** The case's runs, newest first. Read-only; the workspace keeps them live. */
export function useCaseRuns(caseId: string) {
  return useQuery(runsQuery(caseId));
}

/**
 * Mounted once per open case (in the workspace): keeps `runs` live through Realtime
 * (AD-04), polls active runs if the channel is down, and refetches a task's results
 * when one of its runs reaches Succeeded. supabase-js shares channels by name, so this
 * must not be mounted twice for the same case.
 */
export function useCaseRunsLive(caseId: string) {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);

  const query = useQuery({
    ...runsQuery(caseId),
    refetchInterval: (q) => {
      const active = (q.state.data ?? []).some((r) => ACTIVE_RUN_STATUSES.includes(r.status));
      return active && !live ? 5_000 : false;
    },
  });

  // Refetch results for runs that became Succeeded since the last render (any source).
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!query.data) return;
    const succeeded = query.data.filter((r) => r.status === "succeeded");
    if (seen.current) {
      const fresh = succeeded.filter((r) => !seen.current!.has(r.id));
      for (const task of new Set(fresh.map((r) => r.task_type))) {
        void qc.invalidateQueries({ queryKey: resultsKey(caseId, task) });
      }
    }
    seen.current = new Set(succeeded.map((r) => r.id));
  }, [query.data, caseId, qc]);

  useEffect(() => {
    seen.current = null;
    const channel = supabase
      .channel(`runs:${caseId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "runs", filter: `case_id=eq.${caseId}` },
        (payload) => {
          if (payload.eventType === "UPDATE") {
            const row = payload.new as Partial<RunRow> & { id: string };
            const list = qc.getQueryData<RunRow[]>(runsKey(caseId));
            if (list?.some((r) => r.id === row.id)) {
              qc.setQueryData<RunRow[]>(runsKey(caseId), (old) =>
                old?.map((r) => (r.id === row.id ? { ...r, ...pick(row) } : r)),
              );
              return;
            }
          }
          void qc.invalidateQueries({ queryKey: runsKey(caseId) });
        },
      )
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [caseId, qc]);
}

/** The newest run of one task, its active run, and its succeeded runs (newest first). */
export function useTaskRuns(caseId: string, task: TaskType) {
  const { data, isLoading } = useCaseRuns(caseId);
  return useMemo(() => {
    const runs = (data ?? []).filter((r) => r.task_type === task);
    return {
      isLoading,
      runs,
      latest: runs[0] ?? null,
      active: runs.find((r) => ACTIVE_RUN_STATUSES.includes(r.status)) ?? null,
      succeeded: runs.filter((r) => r.status === "succeeded"),
    };
  }, [data, isLoading, task]);
}

export interface StartRunInput {
  case_id: string;
  task_type: TaskType;
  document_ids: string[];
  note_ids?: string[];
  legal_source_ids?: string[];
  params?: Record<string, unknown>;
  idempotency_key: string;
  parent_run_id?: string;
}

/** POST /api/runs. The new run appears through Realtime; we also refetch at once. */
export function useStartRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StartRunInput) =>
      apiFetch<{ run_id: string; status: string }>("/api/runs", { method: "POST", body: input }),
    onSettled: (_data, _err, input) => qc.invalidateQueries({ queryKey: runsKey(input.case_id) }),
  });
}

export function useRunAction(action: "retry" | "cancel") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (run: Pick<RunRow, "id" | "case_id">) =>
      apiFetch<{ run_id: string }>(`/api/runs/${run.id}/${action}`, { method: "POST" }),
    onSettled: (_data, _err, run) => qc.invalidateQueries({ queryKey: runsKey(run.case_id) }),
  });
}

function pick(row: Partial<RunRow>): Partial<RunRow> {
  const keys = RUN_COLUMNS.split(",").map((k) => k.trim()) as (keyof RunRow)[];
  const out: Partial<RunRow> = {};
  for (const k of keys) if (k in row) (out as Record<string, unknown>)[k] = row[k];
  return out;
}
