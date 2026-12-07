import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ApiError, apiFetch } from "@/lib/api";
import { checkFile, detectMime, sha256, storagePath, type AllowedMime } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import { casesKey } from "@/features/cases/useCases";
import { documentsKey } from "./useCaseDocuments";
import { UploadError, uploadToStorage } from "./uploadToStorage";

export type Stage = "queued" | "checking" | "duplicate" | "uploading" | "registering" | "done" | "error";

export interface QueueItem {
  key: string;
  file: File;
  stage: Stage;
  progress: number; // 0..1, upload only
  errorCode?: string;
  duplicateOf?: string; // file name of the existing copy
  allowDuplicate?: boolean;
}

/**
 * UF-03: validate → fingerprint → duplicate warning → direct upload to private storage
 * → register through Express (which starts WF-01). Files are processed one at a time.
 */
export function useUploadQueue(caseId: string) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [items, setItems] = useState<QueueItem[]>([]);
  const running = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const patch = useCallback((key: string, change: Partial<QueueItem>) => {
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...change } : it)));
  }, []);

  const processOne = useCallback(
    async (item: QueueItem) => {
      const problem = checkFile(item.file);
      if (problem) return patch(item.key, { stage: "error", errorCode: problem });
      const mime = detectMime(item.file) as AllowedMime;

      try {
        patch(item.key, { stage: "checking", errorCode: undefined });
        const fingerprint = await sha256(item.file);

        if (!item.allowDuplicate) {
          const { data: existing } = await supabase
            .from("case_documents")
            .select("id, file_name")
            .eq("case_id", caseId)
            .eq("sha256", fingerprint)
            .is("deleted_at", null)
            .limit(1);
          if (existing && existing.length > 0) {
            // FR-B8 / P6: warn and let the lawyer keep both or skip.
            return patch(item.key, { stage: "duplicate", duplicateOf: existing[0].file_name });
          }
        }

        const { data: sessionData } = await supabase.auth.getSession();
        const session = sessionData.session;
        if (!session) throw new ApiError(401, "unauthorized", "Not signed in");

        const documentId = crypto.randomUUID();
        const path = storagePath(session.user.id, caseId, documentId, mime);

        patch(item.key, { stage: "uploading", progress: 0 });
        await uploadToStorage(path, item.file, mime, session.access_token, (p) => patch(item.key, { progress: p }))
          .promise;

        patch(item.key, { stage: "registering", progress: 1 });
        const res = await apiFetch<{ document_id: string; status: "pending" | "failed" }>("/api/documents", {
          method: "POST",
          body: {
            case_id: caseId,
            document_id: documentId,
            file_name: item.file.name,
            storage_path: path,
            mime_type: mime,
            size_bytes: item.file.size,
            sha256: fingerprint,
          },
        });

        patch(item.key, { stage: "done" });
        if (res.status === "failed") toast.warning(t("files.registeredFailedToast", { name: item.file.name }));
        else toast.success(t("files.registeredToast", { name: item.file.name }));
        void qc.invalidateQueries({ queryKey: documentsKey(caseId) });
        void qc.invalidateQueries({ queryKey: casesKey });
      } catch (err) {
        const code =
          err instanceof ApiError
            ? err.code
            : err instanceof UploadError
              ? err.status === 413
                ? "file_too_large"
                : err.status === 401 || err.status === 403
                  ? "unauthorized"
                  : "upload_failed"
              : "internal_error";
        patch(item.key, { stage: "error", errorCode: code });
      }
    },
    [caseId, patch, qc, t],
  );

  // Keys already taken by the loop; a retry releases its key so it can run again.
  const claimed = useRef(new Set<string>());

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (;;) {
        const next = itemsRef.current.find((it) => it.stage === "queued" && !claimed.current.has(it.key));
        if (!next) break;
        claimed.current.add(next.key);
        await processOne(next);
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      running.current = false;
    }
  }, [processOne]);

  useEffect(() => {
    if (items.some((it) => it.stage === "queued")) void pump();
  }, [items, pump]);

  // Finished rows leave the queue on their own; the file is already in the list below.
  useEffect(() => {
    if (!items.some((it) => it.stage === "done")) return;
    const timer = setTimeout(() => setItems((list) => list.filter((it) => it.stage !== "done")), 4000);
    return () => clearTimeout(timer);
  }, [items]);

  const add = useCallback((files: File[]) => {
    setItems((list) => [
      ...list,
      ...files.map((file) => ({ key: crypto.randomUUID(), file, stage: "queued" as Stage, progress: 0 })),
    ]);
  }, []);

  const retry = useCallback(
    (key: string) => {
      claimed.current.delete(key);
      patch(key, { stage: "queued", errorCode: undefined, progress: 0 });
    },
    [patch],
  );
  const uploadDuplicate = useCallback(
    (key: string) => {
      claimed.current.delete(key);
      patch(key, { stage: "queued", allowDuplicate: true });
    },
    [patch],
  );
  const remove = useCallback((key: string) => setItems((list) => list.filter((it) => it.key !== key)), []);
  const clearFinished = useCallback(
    () => setItems((list) => list.filter((it) => it.stage !== "done" && it.stage !== "error")),
    [],
  );

  return { items, add, retry, uploadDuplicate, remove, clearFinished };
}
