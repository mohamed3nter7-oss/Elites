// One error shape for every response: { error: { code, message, request_id } }.
// `code` is stable and the web app translates it; `message` is English, short,
// and never contains case text (FR-L2).

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const errors = {
  unauthorized: () => new HttpError(401, "unauthorized", "Sign in again to continue."),
  invalidBody: (detail: string) => new HttpError(400, "invalid_request", detail),
  notFound: (what: string) => new HttpError(404, `${what}_not_found`, `The ${what.replace("_", " ")} was not found.`),
  forbidden: () => new HttpError(403, "forbidden", "You do not have access to this page."),
  conflict: (code: string, message: string) => new HttpError(409, code, message),
  rateLimited: () => new HttpError(429, "rate_limited", "Too many requests. Wait a moment and try again."),
  notConfigured: () => new HttpError(503, "server_not_configured", "The server is not fully configured yet."),
  dispatchFailed: () =>
    new HttpError(502, "dispatch_failed", "The processing service could not be reached. Try again shortly."),
};
