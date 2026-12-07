import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { NOTE_COLUMNS, type CaseNote } from "@/lib/types";

export const notesKey = (caseId: string) => ["notes", caseId] as const;

/** The case's notes (S-13), newest first. Deleted notes are hidden, never removed (FR-H1). */
export function notesQuery(caseId: string) {
  return {
    queryKey: notesKey(caseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("case_notes")
        .select(NOTE_COLUMNS)
        .eq("case_id", caseId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CaseNote[];
    },
  };
}

export function useNotes(caseId: string, enabled = true) {
  return useQuery({ ...notesQuery(caseId), enabled });
}

export function useAddNote(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { body: string; document_id: string | null }) => {
      // owner_id comes from auth.uid() in the database; the browser never sends it.
      const { data, error } = await supabase
        .from("case_notes")
        .insert({ case_id: caseId, body: input.body, document_id: input.document_id })
        .select(NOTE_COLUMNS)
        .single();
      if (error) throw error;
      return data as CaseNote;
    },
    onSuccess: (note) => {
      qc.setQueryData<CaseNote[]>(notesKey(caseId), (old) => [note, ...(old ?? []).filter((n) => n.id !== note.id)]);
    },
  });
}

export function useEditNote(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const { data, error } = await supabase
        .from("case_notes")
        .update({ body })
        .eq("id", id)
        .select(NOTE_COLUMNS)
        .single();
      if (error) throw error;
      return data as CaseNote;
    },
    onSuccess: (note) => {
      qc.setQueryData<CaseNote[]>(notesKey(caseId), (old) => old?.map((n) => (n.id === note.id ? note : n)));
    },
  });
}

/** Soft delete (deleted_at) so runs that used the note keep their inputs; Undo clears it again. */
export function useSetNoteDeleted(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, deleted }: { id: string; deleted: boolean }) => {
      const { error } = await supabase
        .from("case_notes")
        .update({ deleted_at: deleted ? new Date().toISOString() : null })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, deleted }) => {
      await qc.cancelQueries({ queryKey: notesKey(caseId) });
      const before = qc.getQueryData<CaseNote[]>(notesKey(caseId));
      if (deleted) qc.setQueryData<CaseNote[]>(notesKey(caseId), (old) => old?.filter((n) => n.id !== id));
      return { before };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.before) qc.setQueryData(notesKey(caseId), ctx.before);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notesKey(caseId) }),
  });
}
