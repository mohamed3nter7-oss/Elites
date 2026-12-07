import { Router } from "express";
import { z } from "zod";
import { errors } from "../lib/errors.js";
import { CASE_DOCUMENTS_BUCKET, supabaseAdmin } from "../lib/supabaseAdmin.js";
import { parse } from "../middleware/common.js";

export const casesRouter = Router();

const idParam = z.object({ id: z.uuid() });

/** Every stored object under {owner}/{case}/: registered files, deleted ones and unregistered uploads. */
async function listCaseObjects(ownerId: string, caseId: string): Promise<string[]> {
  const bucket = supabaseAdmin().storage.from(CASE_DOCUMENTS_BUCKET);
  const root = `${ownerId}/${caseId}`;
  const { data: folders, error } = await bucket.list(root, { limit: 1000 });
  if (error) throw error;
  const paths: string[] = [];
  for (const folder of folders ?? []) {
    const { data: files, error: filesError } = await bucket.list(`${root}/${folder.name}`, { limit: 100 });
    if (filesError) throw filesError;
    for (const f of files ?? []) paths.push(`${root}/${folder.name}/${f.name}`);
  }
  return paths;
}

/**
 * DELETE /api/cases/:id — deletes the case for good: its files, results, notes and chat.
 * Refused while a task is running, so n8n never writes into a deleted case.
 */
casesRouter.delete("/:id", async (req, res) => {
  const { id } = parse(idParam, req.params);
  const db = supabaseAdmin();

  // Collect the stored originals first: once the rows are gone the paths are too.
  const paths = await listCaseObjects(req.userId, id);

  const { error } = await db.rpc("delete_case", { p_case_id: id, p_owner_id: req.userId });
  if (error) {
    if (/case not found/.test(error.message ?? "")) throw errors.notFound("case");
    if (/still running/.test(error.message ?? "")) {
      throw errors.conflict("run_active_case", "A task is still running in this case. Stop it first, then delete.");
    }
    throw error;
  }

  // Storage clean-up is best effort: the case is already gone for the lawyer.
  if (paths.length > 0) {
    const { error: removeError } = await db.storage.from(CASE_DOCUMENTS_BUCKET).remove(paths);
    if (removeError) console.warn(`[api] ${req.requestId} case files not removed: ${removeError.message}`);
  }
  res.json({ case_id: id, deleted: true, files_removed: paths.length });
});
