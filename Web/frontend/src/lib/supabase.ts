import { createClient } from "@supabase/supabase-js";

// Browser client: public URL and anon/publishable key only. Row-level security
// decides what a signed-in lawyer can read or write (Architecture §3).
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/+$/, "");
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = createClient(SUPABASE_URL || "http://localhost", SUPABASE_ANON_KEY || "missing-key", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export const CASE_DOCUMENTS_BUCKET = "case-documents";
export const LIBRARY_REQUESTS_BUCKET = "library-requests";
export const LEGAL_CORPUS_BUCKET = "legal-corpus";
