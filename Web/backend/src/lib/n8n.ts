import { env, n8nConfigured, N8N_TIMEOUT_MS } from "../env.js";

export type WebhookPath =
  | "wf-00-ingest"
  | "wf-01-ingest"
  | "wf-02a-summary"
  | "wf-02b-timeline"
  | "wf-03-retrieve"
  | "wf-04-analyze"
  | "wf-05-ask";

/**
 * Calls an n8n webhook with IDs only (AD-02) and the shared secret header.
 * Webhooks respond immediately, so a short timeout is enough.
 * Returns true when n8n accepted the call.
 */
export async function dispatch(path: WebhookPath, body: Record<string, unknown>, requestId: string): Promise<boolean> {
  const url = env.webhookUrl(path);
  if (!n8nConfigured() || !url) {
    console.warn(`[n8n] ${requestId} not configured, skipping ${path}`);
    return false;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Mashoora-Secret": env.MASHOORA_WEBHOOK_SECRET,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(N8N_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[n8n] ${requestId} ${path} answered ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[n8n] ${requestId} ${path} unreachable: ${(err as Error).name}`);
    return false;
  }
}
