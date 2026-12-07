import { Router } from "express";
import { z } from "zod";
import { MAX_FILE_BYTES, SIGNED_URL_SECONDS } from "../env.js";
import { errors, HttpError } from "../lib/errors.js";
import { dispatch } from "../lib/n8n.js";
import { LEGAL_CORPUS_BUCKET, LIBRARY_REQUESTS_BUCKET, supabaseAdmin } from "../lib/supabaseAdmin.js";
import { parse } from "../middleware/common.js";

// Admin: add law books and rulings to the legal library from the web app.
// The browser uploads the PDF to the private legal-corpus bucket (or reuses a library
// request's attachment); this route registers it in legal_source_files and asks n8n WF-00 to
// read, split and index it. WF-00 writes its progress back to the same row.
// Mounted behind requireAdmin.

export const adminLibraryRouter = Router();

/** n8n downloads the file once, right away; an hour covers a busy queue. */
const N8N_FILE_URL_SECONDS = 60 * 60;
/** Indexing a law takes minutes; after this long a queued or processing file may be restarted. */
const STUCK_AFTER_MS = 30 * 60_000;

const SOURCE_TYPES = ["legislation", "case_law", "doctrine"] as const;
const LEGAL_STATUSES = ["in_force", "not_yet_in_force", "repealed"] as const;
const FILE_COLUMNS =
  "id, file_name, title, source_type, law_number, law_year, status, effective_from, treatment, page_count, storage_path, ingestion_status, ingestion_message, ingestion_started_at, ingested_at, article_count, library_request_id, created_at, updated_at";

const idParam = z.object({ id: z.uuid() });

const createBody = z
  .object({
    title: z.string().trim().min(2).max(200),
    source_type: z.enum(SOURCE_TYPES),
    status: z.enum(LEGAL_STATUSES),
    law_number: z
      .string()
      .trim()
      .regex(/^[0-9]{1,5}$/, "law_number must be digits only")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    law_year: z.number().int().min(1800).max(2100).nullish(),
    effective_from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    /** `${upload_id}/${file name}` inside legal-corpus, uploaded by the browser. */
    storage_path: z.string().min(1).max(512).optional(),
    /** Or: use the PDF attached to this library request. */
    library_request_id: z.uuid().optional(),
  })
  .refine((b) => Boolean(b.storage_path) !== Boolean(b.library_request_id), {
    message: "Give either storage_path or library_request_id.",
  })
  .refine((b) => b.source_type !== "legislation" || (b.law_number && b.law_year), {
    message: "Legislation needs law_number and law_year.",
  });

/** Where a stored original lives: "<bucket>/<path>" in legal_source_files.storage_path. */
function splitStoragePath(stored: string): { bucket: string; path: string } {
  const slash = stored.indexOf("/");
  return { bucket: stored.slice(0, slash), path: stored.slice(slash + 1) };
}

async function checkStoredPdf(bucket: string, path: string) {
  const slash = path.lastIndexOf("/");
  const folder = path.slice(0, slash);
  const name = path.slice(slash + 1);
  const { data, error } = await supabaseAdmin().storage.from(bucket).list(folder, { limit: 10, search: name });
  if (error) throw error;
  const stored = data?.find((o) => o.name === name);
  if (!stored) throw errors.invalidBody("The uploaded file was not found in storage. Upload it again.");
  const size = Number(stored.metadata?.size ?? 0);
  const type = String(stored.metadata?.mimetype ?? "");
  if (size > MAX_FILE_BYTES) throw new HttpError(413, "file_too_large", "The file is larger than 50 MB.");
  if (type !== "application/pdf") throw new HttpError(415, "pdf_only", "Only PDF files can be added to the library.");
}

/** Signs a link for n8n and calls WF-00. Marks the file failed when n8n cannot be reached. */
async function startIngestion(fileId: string, storagePath: string, requestId: string) {
  const db = supabaseAdmin();
  const { bucket, path } = splitStoragePath(storagePath);
  const { data: signed, error: signError } = await db.storage.from(bucket).createSignedUrl(path, N8N_FILE_URL_SECONDS);
  if (signError || !signed) throw errors.notFound("file");

  const accepted = await dispatch("wf-00-ingest", { file_id: fileId, file_url: signed.signedUrl }, requestId);
  if (!accepted) {
    await db
      .from("legal_source_files")
      .update({ ingestion_status: "failed", ingestion_message: "dispatch_failed" })
      .eq("id", fileId);
    throw errors.dispatchFailed();
  }
}

async function audit(ownerId: string, event: string, fileId: string, details: Record<string, unknown>, requestId: string) {
  const { error } = await supabaseAdmin().from("audit_events").insert({
    owner_id: ownerId,
    case_id: null,
    event,
    entity_type: "legal_source_file",
    entity_id: fileId,
    details,
  });
  if (error) console.warn(`[api] ${requestId} audit insert failed: ${error.code}`);
}

/**
 * GET /api/admin/library/files — every library file, hidden ones and ingestion progress
 * included (the browser's own grants only see searchable metadata).
 */
adminLibraryRouter.get("/files", async (_req, res) => {
  const { data, error } = await supabaseAdmin()
    .from("legal_source_files")
    .select(FILE_COLUMNS)
    .order("updated_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  res.json({ files: data ?? [] });
});

/** POST /api/admin/library/files — registers an uploaded PDF and starts indexing it. */
adminLibraryRouter.post("/files", async (req, res) => {
  const body = parse(createBody, req.body);
  const db = supabaseAdmin();

  let storagePath: string;
  let uploadKey: string;
  if (body.storage_path) {
    // Must be "<uuid>/<name>.pdf" in the legal-corpus bucket, as the web app uploads it.
    const m = /^([0-9a-f-]{36})\/([^/]+)$/i.exec(body.storage_path);
    if (!m || m[2].includes("..")) throw errors.invalidBody("storage_path must be <upload id>/<file name>.");
    await checkStoredPdf(LEGAL_CORPUS_BUCKET, body.storage_path);
    storagePath = `${LEGAL_CORPUS_BUCKET}/${body.storage_path}`;
    uploadKey = m[1];
  } else {
    const { data: request, error } = await db
      .from("library_requests")
      .select("id, attachment_path")
      .eq("id", body.library_request_id!)
      .maybeSingle();
    if (error) throw error;
    if (!request) throw errors.notFound("request");
    if (!request.attachment_path) throw errors.invalidBody("This request has no attached PDF.");
    await checkStoredPdf(LIBRARY_REQUESTS_BUCKET, request.attachment_path);
    storagePath = `${LIBRARY_REQUESTS_BUCKET}/${request.attachment_path}`;
    uploadKey = request.id;
  }

  // One row per law (number + year), so uploading a law again updates it instead of
  // duplicating it. Rulings and books get a row per upload.
  const fileName =
    body.source_type === "legislation"
      ? `law_${body.law_number}_${body.law_year}.pdf`
      : `${body.source_type}_${uploadKey}.pdf`;

  const { data: existing, error: existingError } = await db
    .from("legal_source_files")
    .select("id, ingestion_status")
    .eq("file_name", fileName)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing && ["queued", "processing"].includes(existing.ingestion_status)) {
    throw errors.conflict("ingestion_running", "This law is being indexed right now. Wait for it to finish.");
  }

  const row = {
    file_name: fileName,
    title: body.title,
    source_type: body.source_type,
    law_number: body.law_number ?? null,
    law_year: body.law_year ?? null,
    status: body.status,
    effective_from: body.effective_from ?? null,
    treatment: "index",
    storage_path: storagePath,
    uploaded_by: req.userId,
    library_request_id: body.library_request_id ?? null,
    ingestion_status: "queued",
    ingestion_message: null,
    ingestion_execution_id: null,
    ingestion_started_at: null,
  };
  const { data: file, error: upsertError } = await db
    .from("legal_source_files")
    .upsert(row, { onConflict: "file_name" })
    .select(FILE_COLUMNS)
    .single();
  if (upsertError) throw upsertError;

  await startIngestion(file.id, storagePath, req.requestId);

  if (body.library_request_id) {
    // The lawyer sees that their request is being handled.
    await db
      .from("library_requests")
      .update({ status: "in_review", reviewed_by: req.userId, reviewed_at: new Date().toISOString() })
      .eq("id", body.library_request_id)
      .eq("status", "pending");
  }
  await audit(req.userId, "legal_file_uploaded", file.id, { file_name: fileName, replaced: Boolean(existing) }, req.requestId);

  res.status(existing ? 200 : 201).json({ file: { ...file, ingestion_status: "queued" } });
});

/** POST /api/admin/library/files/:id/reindex — reads and indexes the stored PDF again. */
adminLibraryRouter.post("/files/:id/reindex", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const db = supabaseAdmin();
  const { data: file, error } = await db
    .from("legal_source_files")
    .select("id, storage_path, ingestion_status, ingestion_started_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!file) throw errors.notFound("file");
  if (!file.storage_path) throw errors.conflict("no_stored_file", "This file was added before uploads were stored. Upload it again.");
  // A run that has said nothing for 30 minutes died without reaching its error handler;
  // the admin may start it again.
  const lastSign = new Date(file.ingestion_started_at ?? file.updated_at).getTime();
  const stuck = Date.now() - lastSign > STUCK_AFTER_MS;
  if (["queued", "processing"].includes(file.ingestion_status) && !stuck) {
    throw errors.conflict("ingestion_running", "This law is being indexed right now. Wait for it to finish.");
  }
  const { error: updateError } = await db
    .from("legal_source_files")
    .update({ ingestion_status: "queued", ingestion_message: null, ingestion_execution_id: null, ingestion_started_at: null })
    .eq("id", id);
  if (updateError) throw updateError;

  await startIngestion(id, file.storage_path, req.requestId);
  await audit(req.userId, "legal_file_reindexed", id, {}, req.requestId);
  res.json({ id, ingestion_status: "queued" });
});

const visibilityBody = z.object({ searchable: z.boolean() });

/**
 * POST /api/admin/library/files/:id/visibility — hides a file's articles from every search
 * (treatment "exclude") or shows them again ("index"). Nothing is deleted, so past results
 * that cite these articles keep working.
 */
adminLibraryRouter.post("/files/:id/visibility", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const { searchable } = parse(visibilityBody, req.body);
  const { data, error } = await supabaseAdmin()
    .from("legal_source_files")
    .update({
      treatment: searchable ? "index" : "exclude",
      treatment_reason: searchable ? null : "hidden by admin",
    })
    .eq("id", id)
    .select("id, treatment")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw errors.notFound("file");
  await audit(req.userId, searchable ? "legal_file_shown" : "legal_file_hidden", id, {}, req.requestId);
  res.json(data);
});

/** GET /api/admin/library/files/:id/file-url — short-lived link to the stored PDF. */
adminLibraryRouter.get("/files/:id/file-url", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const { data, error } = await supabaseAdmin().from("legal_source_files").select("storage_path").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data?.storage_path) throw errors.notFound("file");
  const { bucket, path } = splitStoragePath(data.storage_path);
  const { data: signed, error: signError } = await supabaseAdmin().storage.from(bucket).createSignedUrl(path, SIGNED_URL_SECONDS);
  if (signError || !signed) throw errors.notFound("file");
  res.json({ signed_url: signed.signedUrl, expires_in: SIGNED_URL_SECONDS });
});
