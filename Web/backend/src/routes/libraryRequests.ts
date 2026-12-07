import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { MAX_FILE_BYTES, SIGNED_URL_SECONDS } from "../env.js";
import { errors, HttpError } from "../lib/errors.js";
import { LIBRARY_REQUESTS_BUCKET, supabaseAdmin } from "../lib/supabaseAdmin.js";
import { parse } from "../middleware/common.js";

// Library requests: a lawyer asks the admin to add a law, a Cassation collection or a
// book to the legal library, optionally with the PDF. The browser only reads its own
// rows; every write goes through here.

export const libraryRequestsRouter = Router();
export const adminLibraryRequestsRouter = Router();

const KINDS = ["law", "cassation", "book", "other"] as const;
const STATUSES = ["pending", "in_review", "added", "rejected"] as const;
const MAX_OPEN_REQUESTS = 20;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const createBody = z.object({
  id: z.uuid(),
  kind: z.enum(KINDS),
  title: z.string().trim().min(2).max(300),
  law_number: optionalText(20),
  law_year: z.number().int().min(1800).max(2100).nullish(),
  source_url: z
    .string()
    .trim()
    .max(1000)
    .regex(/^https?:\/\//i, "must start with http:// or https://")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  details: optionalText(2000),
  attachment: z
    .object({
      storage_path: z.string().min(1).max(512),
      file_name: z.string().trim().min(1).max(255),
    })
    .optional(),
});

const idParam = z.object({ id: z.uuid() });

/** POST /api/library-requests — files a new request (attachment already uploaded by the browser). */
libraryRequestsRouter.post("/", async (req, res) => {
  const body = parse(createBody, req.body);
  const db = supabaseAdmin();

  // Stop accidental floods: a lawyer may have a limited number of open requests.
  const { count, error: countError } = await db
    .from("library_requests")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", req.userId)
    .in("status", ["pending", "in_review"]);
  if (countError) throw countError;
  if ((count ?? 0) >= MAX_OPEN_REQUESTS) {
    throw errors.conflict("too_many_open_requests", "You have too many open requests. Wait for the admin to review them.");
  }

  let attachment: { path: string; name: string; size: number } | null = null;
  if (body.attachment) {
    // The file must sit in the caller's own folder for this request, and really exist.
    const prefix = `${req.userId}/${body.id}/`;
    const path = body.attachment.storage_path;
    const objectName = path.slice(prefix.length);
    if (!path.startsWith(prefix) || !objectName || objectName.includes("/") || objectName.includes("..")) {
      throw errors.invalidBody("attachment.storage_path does not match your folder for this request.");
    }
    const { data: objects, error: listError } = await db.storage
      .from(LIBRARY_REQUESTS_BUCKET)
      .list(prefix.slice(0, -1), { limit: 10, search: objectName });
    if (listError) throw listError;
    const stored = objects?.find((o) => o.name === objectName);
    if (!stored) throw errors.invalidBody("The attached file was not found in storage. Attach it again.");
    const size = Number(stored.metadata?.size ?? 0);
    const type = String(stored.metadata?.mimetype ?? "");
    if (size > MAX_FILE_BYTES) throw new HttpError(413, "file_too_large", "The file is larger than 50 MB.");
    if (type !== "application/pdf") throw new HttpError(415, "pdf_only", "Only PDF files can be attached.");
    attachment = { path, name: body.attachment.file_name, size: size || 1 };
  }

  const { data, error } = await db
    .from("library_requests")
    .insert({
      id: body.id,
      owner_id: req.userId,
      kind: body.kind,
      title: body.title,
      law_number: body.law_number,
      law_year: body.law_year ?? null,
      source_url: body.source_url ?? null,
      details: body.details,
      attachment_path: attachment?.path ?? null,
      attachment_name: attachment?.name ?? null,
      attachment_size: attachment?.size ?? null,
    })
    .select("id, status")
    .single();
  if (error) {
    if (error.code === "23505") throw errors.conflict("request_exists", "This request was already sent.");
    throw error;
  }
  res.status(201).json(data);
});

/** GET /api/library-requests/:id/file-url — the requester's own attachment. */
libraryRequestsRouter.get("/:id/file-url", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const { data, error } = await supabaseAdmin()
    .from("library_requests")
    .select("attachment_path")
    .eq("id", id)
    .eq("owner_id", req.userId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.attachment_path) throw errors.notFound("file");
  res.json(await signedUrl(data.attachment_path));
});

async function signedUrl(path: string) {
  const { data, error } = await supabaseAdmin()
    .storage.from(LIBRARY_REQUESTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error || !data) throw errors.notFound("file");
  return { signed_url: data.signedUrl, expires_in: SIGNED_URL_SECONDS };
}

// ---- Admin -----------------------------------------------------------------------

export async function isAdmin(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().from("app_admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/** Only users listed in app_admins pass. Others get 403 with no detail. */
export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!(await isAdmin(req.userId))) return next(errors.forbidden());
    next();
  } catch (err) {
    next(err);
  }
}

const listQuery = z.object({ status: z.enum(STATUSES).optional() });

/** GET /api/admin/library-requests?status= — every request with the requester's name and email. */
adminLibraryRequestsRouter.get("/", async (req, res) => {
  const q = parse(listQuery, req.query);
  const { data, error } = await supabaseAdmin().rpc("admin_list_library_requests", { p_status: q.status ?? null });
  if (error) throw error;
  res.json({ requests: data ?? [] });
});

const reviewBody = z.object({
  status: z.enum(STATUSES),
  admin_note: optionalText(1000),
});

/** POST /api/admin/library-requests/:id — sets the status and an optional note for the lawyer. */
adminLibraryRequestsRouter.post("/:id", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const body = parse(reviewBody, req.body);
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("library_requests")
    .update({
      status: body.status,
      admin_note: body.admin_note,
      reviewed_by: req.userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id, owner_id, status")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw errors.notFound("request");

  const { error: auditError } = await db.from("audit_events").insert({
    owner_id: data.owner_id,
    case_id: null,
    event: "library_request_reviewed",
    entity_type: "library_request",
    entity_id: data.id,
    details: { status: data.status, reviewed_by: req.userId },
  });
  if (auditError) console.warn(`[api] ${req.requestId} audit insert failed: ${auditError.code}`);

  res.json({ id: data.id, status: data.status });
});

/** GET /api/admin/library-requests/:id/file-url — short-lived link to the attached PDF. */
adminLibraryRequestsRouter.get("/:id/file-url", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const { data, error } = await supabaseAdmin()
    .from("library_requests")
    .select("attachment_path")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data?.attachment_path) throw errors.notFound("file");
  res.json(await signedUrl(data.attachment_path));
});
