import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, supabaseConfigured } from "../env.js";
import { errors } from "./errors.js";

let client: SupabaseClient | null = null;

/** Service-role client. Lives only on the server (Architecture §3). */
export function supabaseAdmin(): SupabaseClient {
  if (!supabaseConfigured()) throw errors.notConfigured();
  if (!client) {
    client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}

export const CASE_DOCUMENTS_BUCKET = "case-documents";
export const LIBRARY_REQUESTS_BUCKET = "library-requests";
export const LEGAL_CORPUS_BUCKET = "legal-corpus";
