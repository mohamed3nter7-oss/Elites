import { Router, type Request } from "express";
import { z } from "zod";
import { errors, HttpError } from "../lib/errors.js";
import { dispatch, type WebhookPath } from "../lib/n8n.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import { parse } from "../middleware/common.js";

export const runsRouter = Router();

const TASK_TYPES = ["summary", "timeline", "retrieval", "analysis", "ask"] as const;
type TaskType = (typeof TASK_TYPES)[number];

const WEBHOOK: Record<TaskType, WebhookPath> = {
  summary: "wf-02a-summary",
  timeline: "wf-02b-timeline",
  retrieval: "wf-03-retrieve",
  analysis: "wf-04-analyze",
  ask: "wf-05-ask",
};

const DISPATCH_FAILED_MESSAGE = "The AI service could not be reached. Use Retry to try again.";
const MAX_IDS = 200;

const ids = z.array(z.uuid()).max(MAX_IDS).default([]);

const createBody = z.object({
  case_id: z.uuid(),
  task_type: z.enum(TASK_TYPES),
  document_ids: ids,
  note_ids: ids,
  legal_source_ids: ids,
  params: z.record(z.string(), z.unknown()).default({}),
  idempotency_key: z.string().trim().min(8).max(100),
  parent_run_id: z.uuid().optional(),
});

const idParam = z.object({ id: z.uuid() });

/**
 * create_run checks ownership, readiness and accepted legal sources in the database
 * and raises plain-text exceptions. Map each to a stable code the web app translates.
 */
const CREATE_RUN_ERRORS: Array<[RegExp, number, string]> = [
  [/case not found, not owned, or archived/, 409, "case_unavailable"],
  [/no documents selected/, 400, "no_documents"],
  [/invalid document selection/, 400, "invalid_selection"],
  [/ask needs params\.question/, 400, "question_required"],
  [/retrieval needs params\.summary_id/, 400, "summary_required"],
  [/analysis needs at least one accepted legal source/, 400, "legal_sources_required"],
  [/must first be accepted/, 400, "legal_not_accepted"],
  [/invalid note selection/, 400, "invalid_notes"],
  [/only allowed for analysis and ask/, 400, "invalid_request"],
  [/parent run does not belong/, 400, "invalid_request"],
];

function mapCreateRunError(message: string): HttpError | null {
  for (const [pattern, status, code] of CREATE_RUN_ERRORS) {
    if (pattern.test(message)) {
      // Strip the "create_run: " prefix so the English message reads cleanly.
      return new HttpError(status, code, message.replace(/^create_run:\s*/, ""));
    }
  }
  return null;
}

async function loadOwnedRun(req: Request) {
  const { id } = parse(idParam, req.params);
  const { data, error } = await supabaseAdmin()
    .from("runs")
    .select("id, case_id, task_type, status")
    .eq("id", id)
    .eq("owner_id", req.userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw errors.notFound("run");
  return data as { id: string; case_id: string; task_type: TaskType; status: string };
}

async function audit(req: Request, caseId: string, event: string, runId: string) {
  const { error } = await supabaseAdmin().from("audit_events").insert({
    owner_id: req.userId,
    case_id: caseId,
    event,
    entity_type: "run",
    entity_id: runId,
  });
  if (error) console.warn(`[api] ${req.requestId} audit insert failed: ${error.code}`);
}

/**
 * POST /api/runs
 * Freezes the lawyer's selection into a run (create_run), then starts the task's
 * workflow with the run id only (AD-02). Answers 202; the browser follows the run
 * through Realtime on `runs`.
 */
runsRouter.post("/", async (req, res) => {
  const body = parse(createBody, req.body);
  const db = supabaseAdmin();

  // An idempotent replay (double click, network retry) returns the same run and
  // must not start the workflow a second time.
  const { data: existing, error: existingError } = await db
    .from("runs")
    .select("id, status")
    .eq("case_id", body.case_id)
    .eq("owner_id", req.userId)
    .eq("idempotency_key", body.idempotency_key)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) {
    res.status(202).json({ run_id: existing.id, status: existing.status, replay: true });
    return;
  }

  // One active run per task at a time (Ask is a conversation and may queue up).
  if (body.task_type !== "ask") {
    const { data: active, error: activeError } = await db
      .from("runs")
      .select("id")
      .eq("case_id", body.case_id)
      .eq("owner_id", req.userId)
      .eq("task_type", body.task_type)
      .in("status", ["queued", "running"])
      .limit(1);
    if (activeError) throw activeError;
    if (active && active.length > 0) {
      throw errors.conflict("run_active", "This task is already running for this case. Wait for it or cancel it.");
    }
  }

  const { data: runId, error: createError } = await db.rpc("create_run", {
    p_case_id: body.case_id,
    p_owner_id: req.userId,
    p_task_type: body.task_type,
    p_document_ids: body.document_ids,
    p_note_ids: body.note_ids,
    p_legal_source_ids: body.legal_source_ids,
    p_params: body.params,
    p_idempotency_key: body.idempotency_key,
    p_parent_run_id: body.parent_run_id ?? null,
  });
  if (createError) {
    const mapped = mapCreateRunError(createError.message ?? "");
    if (mapped) throw mapped;
    throw createError;
  }
  const run_id = runId as string;

  // Ask: the question is stored as the user's chat message (the browser has no insert grant).
  if (body.task_type === "ask") {
    const question = String(body.params.question ?? "").trim();
    const { error: chatError } = await db.from("chat_messages").insert({
      case_id: body.case_id,
      owner_id: req.userId,
      run_id,
      role: "user",
      content: question,
    });
    if (chatError) {
      await db.rpc("cancel_run", { p_run_id: run_id, p_owner_id: req.userId });
      throw chatError;
    }
  }

  // Start the workflow. If n8n cannot be reached the run becomes Failed (temporary),
  // so the screen shows Retry instead of a run stuck in Queued (R-05).
  const started = await dispatch(WEBHOOK[body.task_type], { run_id }, req.requestId);
  if (!started) {
    const { error: failError } = await db.rpc("fail_run", {
      p_run_id: run_id,
      p_error_code: "dispatch_failed",
      p_error_message: DISPATCH_FAILED_MESSAGE,
      p_error_kind: "temporary",
    });
    if (failError) console.warn(`[api] ${req.requestId} fail_run failed: ${failError.code}`);
  }

  res.status(202).json({ run_id, status: started ? "queued" : "failed" });
});

/** POST /api/runs/:id/retry — restarts a failed run; start_run clears its old outputs. */
runsRouter.post("/:id/retry", async (req, res) => {
  const run = await loadOwnedRun(req);
  if (run.status !== "failed") {
    throw errors.conflict("not_failed", "Only failed runs can be retried.");
  }
  const { data: caseRow, error: caseError } = await supabaseAdmin()
    .from("cases")
    .select("status")
    .eq("id", run.case_id)
    .eq("owner_id", req.userId)
    .maybeSingle();
  if (caseError) throw caseError;
  if (!caseRow || caseRow.status !== "active") {
    throw errors.conflict("case_archived", "This case is archived. Unarchive it to run tasks.");
  }

  const started = await dispatch(WEBHOOK[run.task_type], { run_id: run.id }, req.requestId);
  if (!started) throw errors.dispatchFailed();
  await audit(req, run.case_id, "run_retry", run.id);
  res.status(202).json({ run_id: run.id });
});

/** POST /api/runs/:id/cancel — stops a queued or running run and removes what it wrote. */
runsRouter.post("/:id/cancel", async (req, res) => {
  const run = await loadOwnedRun(req);
  if (run.status !== "queued" && run.status !== "running") {
    throw errors.conflict("not_active", "This run has already finished.");
  }
  const { error } = await supabaseAdmin().rpc("cancel_run", { p_run_id: run.id, p_owner_id: req.userId });
  if (error) {
    // Finished between the check and the cancel.
    if (/already finished/.test(error.message ?? "")) {
      throw errors.conflict("not_active", "This run has already finished.");
    }
    throw error;
  }
  res.json({ run_id: run.id, status: "canceled" });
});
