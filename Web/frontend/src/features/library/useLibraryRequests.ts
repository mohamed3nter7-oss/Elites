import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import {
  LIBRARY_REQUEST_COLUMNS,
  type AdminLibraryRequest,
  type LibraryRequest,
  type LibraryRequestKind,
  type LibraryRequestStatus,
} from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";

export const myRequestsKey = ["library-requests", "mine"] as const;
export const adminRequestsKey = ["library-requests", "admin"] as const;

/** Whether the signed-in user may review library requests (app_admins, checked by the API). */
export function useMe() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ["me", session?.user.id ?? ""],
    enabled: Boolean(session),
    staleTime: 5 * 60_000,
    queryFn: () => apiFetch<{ user_id: string; is_admin: boolean }>("/api/me"),
  });
}

/** The lawyer's own requests. RLS limits rows to the owner. */
export function useMyLibraryRequests() {
  return useQuery({
    queryKey: myRequestsKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("library_requests")
        .select(LIBRARY_REQUEST_COLUMNS)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as LibraryRequest[];
    },
  });
}

export interface NewLibraryRequest {
  id: string;
  kind: LibraryRequestKind;
  title: string;
  law_number?: string;
  law_year?: number | null;
  source_url?: string;
  details?: string;
  attachment?: { storage_path: string; file_name: string };
}

export function useCreateLibraryRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewLibraryRequest) =>
      apiFetch<{ id: string; status: LibraryRequestStatus }>("/api/library-requests", { method: "POST", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: myRequestsKey }),
  });
}

/** Opens an attached PDF through a short-lived signed link. */
export async function openRequestFile(id: string, asAdmin: boolean) {
  // Open the tab first so the browser does not block it as a pop-up after the await.
  const tab = window.open("about:blank", "_blank");
  try {
    const path = asAdmin ? `/api/admin/library-requests/${id}/file-url` : `/api/library-requests/${id}/file-url`;
    const { signed_url } = await apiFetch<{ signed_url: string }>(path);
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

// ---- Admin ----------------------------------------------------------------------

export function useAdminLibraryRequests(enabled: boolean) {
  return useQuery({
    queryKey: adminRequestsKey,
    enabled,
    queryFn: async () => (await apiFetch<{ requests: AdminLibraryRequest[] }>("/api/admin/library-requests")).requests,
  });
}

export function useReviewLibraryRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, admin_note }: { id: string; status: LibraryRequestStatus; admin_note: string }) =>
      apiFetch<{ id: string; status: LibraryRequestStatus }>(`/api/admin/library-requests/${id}`, {
        method: "POST",
        body: { status, admin_note },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminRequestsKey }),
  });
}
