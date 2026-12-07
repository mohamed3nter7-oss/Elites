import { Router, type Request } from "express";
import { z } from "zod";
import { MAX_FILE_BYTES, SIGNED_URL_SECONDS } from "../env.js";
import { errors, HttpError } from "../lib/errors.js";
import { dispatch } from "../lib/n8n.js";
import { CASE_DOCUMENTS_BUCKET, supabaseAdmin } from "../lib/supabaseAdmin.js";
import { parse } from "../middleware/common.js";

export const documentsRouter = Router();

const ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png"] as const;
const DISPATCH_FAILED_MESSAGE = "The processing service could not be reached. Use Retry to try again.";

const registerBody = z.object({
  case_id: z.uuid(),
  document_id: z.uuid(),
  file_name: z.string().trim().min(1).max(255),
  storage_path: z.string().min(1).max(512),
  mime_type: z.enum(ALLOWED_MIME),
  size_bytes: z.number().int().positive().max(MAX_FILE_BYTES),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});

const idParam = z.object({ id: z.uuid() });

async function loadOwnedDocument(req: Request) {
  const { id } = parse(idParam, req.params);
  const { data, error } = await supabaseAdmin()
    .from("case_documents")
    .select("id, case_id, owner_id, status, storage_path")
    .eq("id", id)
    .eq("owner_id", req.userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw errors.notFound("document");
  return data;
}

async function audit(req: Request, caseId: string, event: string, documentId: string) {
  // Audit is best effort: a failed audit insert must not fail the user's action.
  const { error } = await supabaseAdmin().from("audit_events").insert({
    owner_id: req.userId,
    case_id: caseId,
    event,
    entity_type: "document",
    entity_id: documentId,
  });
  if (error) console.warn(`[api] ${req.requestId} audit insert failed: ${error.code}`);
}

/**
 * POST /api/documents
 * Registers a file the browser already uploaded to private storage and starts WF-01.
 * Checks: path prefix, type, size, that the object really exists, and case ownership (FR-B1).
 */
documentsRouter.post("/", async (req, res) => {
  const body = parse(registerBody, req.body);
  const db = supabaseAdmin();

  // 1. The path must be inside the caller's own folder for this case and document.
  const prefix = `${req.userId}/${body.case_id}/${body.document_id}/`;
  const objectName = body.storage_path.slice(prefix.length);
  if (!body.storage_path.startsWith(prefix) || !objectName || objectName.includes("/") || objectName.includes("..")) {
    throw errors.invalidBody("storage_path does not match your folder for this case.");
  }

  // 2. The case must be the caller's and active.
  const { data: caseRow, error: caseError } = await db
    .from("cases")
    .select("id, status")
    .eq("id", body.case_id)
    .eq("owner_id", req.userId)
    .maybeSingle();
  if (caseError) throw caseError;
  if (!caseRow) throw errors.notFound("case");
  if (caseRow.status !== "active") {
    throw errors.conflict("case_archived", "This case is archived. Unarchive it to add files.");
  }

  // 3. The object must exist; trust storage's size and type over the request body.
  const { data: objects, error: listError } = await db.storage
    .from(CASE_DOCUMENTS_BUCKET)
    .list(prefix.slice(0, -1), { limit: 10, search: objectName });
  if (listError) throw listError;
  const stored = objects?.find((o) => o.name === objectName);
  if (!stored) throw errors.invalidBody("The uploaded file was not found in storage. Upload it again.");
  const storedSize = Number(stored.metadata?.size ?? body.size_bytes);
  const storedType = String(stored.metadata?.mimetype ?? body.mime_type);
  if (storedSize > MAX_FILE_BYTES) {
    throw new HttpError(413, "file_too_large", "The file is larger than 50 MB.");
  }
  if (!ALLOWED_MIME.includes(storedType as (typeof ALLOWED_MIME)[number])) {
    throw new HttpError(415, "unsupported_type", "Only PDF, JPG and PNG files are accepted.");
  }

  // 4. Register the file as Pending.
  const { error: insertError } = await db.from("case_documents").insert({
    id: body.document_id,
    case_id: body.case_id,
    owner_id: req.userId,
    file_name: body.file_name,
    storage_path: body.storage_path,
    mime_type: storedType,
    size_bytes: storedSize,
    sha256: body.sha256 ?? null,
    status: "pending",
  });
  if (insertError) {
    if (insertError.code === "23505") {
      throw errors.conflict("document_exists", "This file is already registered.");
    }
    throw insertError;
  }
  await audit(req, body.case_id, "document_registered", body.document_id);

  // 5. Start WF-01. If n8n cannot be reached, mark the file Failed (temporary) so the
  //    screen shows Retry instead of a file stuck in Pending (R-05).
  const started = await dispatch("wf-01-ingest", { document_id: body.document_id, next_page: 1 }, req.requestId);
  if (!started) {
    await db.rpc("fail_document", {
      p_document_id: body.document_id,
      p_message: DISPATCH_FAILED_MESSAGE,
      p_error_kind: "temporary",
    });
  }

  res.status(202).json({ document_id: body.document_id, status: started ? "pending" : "failed" });
});

/** POST /api/documents/:id/retry — restarts WF-01 for a failed file (FR-B7). */
documentsRouter.post("/:id/retry", async (req, res) => {
  const doc = await loadOwnedDocument(req);
  if (doc.status !== "failed") {
    throw errors.conflict("not_failed", "Only failed files can be retried.");
  }
  const started = await dispatch("wf-01-ingest", { document_id: doc.id, next_page: 1 }, req.requestId);
  if (!started) {
    await supabaseAdmin().rpc("fail_document", {
      p_document_id: doc.id,
      p_message: DISPATCH_FAILED_MESSAGE,
      p_error_kind: "temporary",
    });
    throw errors.dispatchFailed();
  }
  await audit(req, doc.case_id, "document_retry", doc.id);
  res.status(202).json({ document_id: doc.id });
});

/** GET /api/documents/:id/signed-url — short-lived link to the original (FR-B2, FR-F3). */
documentsRouter.get("/:id/signed-url", async (req, res) => {
  const doc = await loadOwnedDocument(req);
  const { data, error } = await supabaseAdmin()
    .storage.from(CASE_DOCUMENTS_BUCKET)
    .createSignedUrl(doc.storage_path, SIGNED_URL_SECONDS);
  if (error || !data) throw errors.notFound("file");
  res.json({ signed_url: data.signedUrl, expires_in: SIGNED_URL_SECONDS });
});

/**
 * DELETE /api/documents/:id — removes a file from the case. The original is deleted from
 * storage and the file can no longer be chosen for a task. The row is kept (deleted_at) so
 * past results and their history stay intact (Schema v1.2 soft delete).
 */
documentsRouter.delete("/:id", async (req, res) => {
  const doc = await loadOwnedDocument(req);
  const db = supabaseAdmin();

  const { error } = await db
    .from("case_documents")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", doc.id)
    .eq("owner_id", req.userId)
    .is("deleted_at", null);
  if (error) throw error;

  const { error: removeError } = await db.storage.from(CASE_DOCUMENTS_BUCKET).remove([doc.storage_path]);
  if (removeError) console.warn(`[api] ${req.requestId} original not removed: ${removeError.message}`);

  await audit(req, doc.case_id, "document_deleted", doc.id);
  res.json({ document_id: doc.id, deleted: true });
});
