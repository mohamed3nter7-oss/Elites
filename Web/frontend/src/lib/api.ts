import type { TFunction } from "i18next";
import { supabase } from "./supabase";

// Every AI task and every file registration goes through Express, never to n8n directly.
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init: { method?: "GET" | "POST" | "DELETE"; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "unauthorized", "Not signed in");

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", "Network error");
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json?.error ?? {};
    throw new ApiError(res.status, err.code ?? "internal_error", err.message ?? res.statusText, err.request_id);
  }
  return json as T;
}

/** Turns any error into a short, translated sentence for the lawyer. */
/** The lawyer-facing text for an error; `fallback` names the code used for non-API errors. */
export function errorText(t: TFunction, err: unknown, fallback = "internal_error"): string {
  const code = err instanceof ApiError ? err.code : fallback;
  return t(`errors.${code}`, { defaultValue: t("errors.internal_error") });
}
