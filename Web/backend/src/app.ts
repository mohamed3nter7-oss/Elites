import cors from "cors";
import express from "express";
import { n8nConfigured, originAllowed, supabaseConfigured } from "./env.js";
import { requireUser } from "./middleware/auth.js";
import { accessLog, errorHandler, notFoundRoute, rateLimit, requestId } from "./middleware/common.js";
import { adminLibraryRouter } from "./routes/adminLibrary.js";
import { casesRouter } from "./routes/cases.js";
import { documentsRouter } from "./routes/documents.js";
import { legalRouter } from "./routes/legal.js";
import { adminLibraryRequestsRouter, isAdmin, libraryRequestsRouter, requireAdmin } from "./routes/libraryRequests.js";
import { runsRouter } from "./routes/runs.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);

  app.use((_req, res, next) => {
    // JSON only: never sniffed, framed or cached by shared caches.
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(requestId);
  app.use(accessLog);
  app.use(
    cors({
      origin(origin, cb) {
        // No Origin header = same-origin or server-to-server call.
        if (!origin || originAllowed(origin)) return cb(null, true);
        return cb(null, false);
      },
      methods: ["GET", "POST", "DELETE"],
      allowedHeaders: ["authorization", "content-type"],
      exposedHeaders: ["x-request-id"],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  // Public: lets the web app and the team check the deployment. Reveals no values.
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, supabase: supabaseConfigured(), n8n: n8nConfigured() });
  });

  app.use("/api", requireUser, rateLimit);
  app.use("/api/cases", casesRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/runs", runsRouter);
  app.use("/api/legal", legalRouter);
  app.use("/api/library-requests", libraryRequestsRouter);
  app.use("/api/admin/library-requests", requireAdmin, adminLibraryRequestsRouter);
  app.use("/api/admin/library", requireAdmin, adminLibraryRouter);

  // What the web app needs to know about the signed-in user beyond their session.
  app.get("/api/me", async (req, res, next) => {
    try {
      res.json({ user_id: req.userId, is_admin: await isAdmin(req.userId) });
    } catch (err) {
      next(err);
    }
  });

  app.use(notFoundRoute);
  app.use(errorHandler);
  return app;
}

// Vercel's Express preset may load this file as the function entry: it needs a default export.
export default createApp();
