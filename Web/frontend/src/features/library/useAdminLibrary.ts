import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { LegalSourceType, LegalStatus, LibraryFile } from "@/lib/types";
import { adminRequestsKey } from "./useLibraryRequests";

export const libraryFilesKey = ["admin", "library-files"] as const;

/** Indexing is still going: the list refreshes itself until it settles. */
export function isIngesting(f: Pick<LibraryFile, "ingestion_status">) {
  return f.ingestion_status === "queued" || f.ingestion_status === "processing";
}

/** Every file in the legal library, hidden ones included (admin API). */
export function useLibraryFiles(enabled: boolean) {
  return useQuery({
    queryKey: libraryFilesKey,
    enabled,
    queryFn: async () => (await apiFetch<{ files: LibraryFile[] }>("/api/admin/library/files")).files,
    refetchInterval: (q) => (q.state.data?.some(isIngesting) ? 5_000 : false),
  });
}

export interface NewLibraryFile {
  title: string;
  source_type: LegalSourceType;
  status: LegalStatus;
  law_number?: string;
  law_year?: number | null;
  effective_from?: string;
  /** "<upload id>/original.pdf" in the legal-corpus bucket. */
  storage_path?: string;
  /** Or: index the PDF attached to this library request. */
  library_request_id?: string;
}

export function useAddLibraryFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewLibraryFile) =>
      apiFetch<{ file: LibraryFile }>("/api/admin/library/files", { method: "POST", body }),
    onSettled: (_d, _e, body) => {
      void qc.invalidateQueries({ queryKey: libraryFilesKey });
      if (body.library_request_id) void qc.invalidateQueries({ queryKey: adminRequestsKey });
    },
  });
}

export function useReindexLibraryFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string }>(`/api/admin/library/files/${id}/reindex`, { method: "POST" }),
    onSettled: () => qc.invalidateQueries({ queryKey: libraryFilesKey }),
  });
}

export function useSetLibraryFileVisibility() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, searchable }: { id: string; searchable: boolean }) =>
      apiFetch<{ id: string }>(`/api/admin/library/files/${id}/visibility`, { method: "POST", body: { searchable } }),
    onSettled: () => qc.invalidateQueries({ queryKey: libraryFilesKey }),
  });
}

/** Opens the stored PDF through a short-lived signed link. */
export async function openLibraryFile(id: string) {
  const tab = window.open("about:blank", "_blank");
  try {
    const { signed_url } = await apiFetch<{ signed_url: string }>(`/api/admin/library/files/${id}/file-url`);
    if (tab) {
      tab.opener = null;
      tab.location.href = signed_url;
    } else {
      window.location.assign(signed_url);
    }
  } catch (err) {
    tab?.close();
    throw err;
  }
}
