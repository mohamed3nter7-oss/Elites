import type { NextFunction, Request, Response } from "express";
import { errors } from "../lib/errors.js";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      userId: string;
    }
  }
}

/**
 * Verifies the Supabase session token. The owner of every request comes from
 * this verified token, never from the request body (Architecture §4, step 3).
 */
export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return next(errors.unauthorized());

  try {
    const { data, error } = await supabaseAdmin().auth.getUser(token);
    if (error || !data.user) return next(errors.unauthorized());
    req.userId = data.user.id;
    next();
  } catch (err) {
    next(err);
  }
}
