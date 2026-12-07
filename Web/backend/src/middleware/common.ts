import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodType } from "zod";
import { errors, HttpError } from "../lib/errors.js";

export function requestId(req: Request, res: Response, next: NextFunction) {
  req.requestId = randomUUID();
  res.setHeader("x-request-id", req.requestId);
  next();
}

/** Logs method, path, status and duration only: never bodies, never case text (FR-L2). */
export function accessLog(req: Request, res: Response, next: NextFunction) {
  const started = Date.now();
  res.on("finish", () => {
    console.log(`[api] ${req.requestId} ${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
  });
  next();
}

// Simple per-user sliding window. On serverless it is per instance, which is enough
// to stop accidental loops from the UI; it is not a security boundary.
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const hits = new Map<string, number[]>();

export function rateLimit(req: Request, _res: Response, next: NextFunction) {
  const key = req.userId ?? req.ip ?? "anon";
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) return next(errors.rateLimited());
  recent.push(now);
  hits.set(key, recent);
  next();
}

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (err) {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      throw errors.invalidBody(first ? `${first.path.join(".") || "body"}: ${first.message}` : "Invalid request.");
    }
    throw err;
  }
}

export function notFoundRoute(_req: Request, _res: Response, next: NextFunction) {
  next(new HttpError(404, "route_not_found", "Unknown endpoint."));
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const known = err instanceof HttpError;
  const status = known ? err.status : 500;
  const code = known ? err.code : "internal_error";
  const message = known ? err.message : "Something went wrong on our side. Try again.";
  if (!known) {
    console.error(`[api] ${req.requestId} unhandled ${(err as Error)?.name ?? "error"}: ${(err as Error)?.message ?? ""}`);
  }
  res.status(status).json({ error: { code, message, request_id: req.requestId } });
}
