import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { hasExplicitLanguage, rememberLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { Language, Profile } from "@/lib/types";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  setLanguage: (lang: Language) => Promise<void>;
  /** Saves the display name; throws when the database refuses. */
  updateFullName: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Load the profile once per signed-in user; the profile remembers the interface language (UF-01.4).
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    let active = true;
    supabase
      .from("profiles")
      .select("id, full_name, preferred_language")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setProfile(data as Profile);
        if (!hasExplicitLanguage() && data.preferred_language !== i18n.language) {
          void i18n.changeLanguage(data.preferred_language);
        }
      });
    return () => {
      active = false;
    };
  }, [userId, i18n]);

  const setLanguage = useCallback(
    async (lang: Language) => {
      rememberLanguage(lang);
      await i18n.changeLanguage(lang);
      if (userId) {
        setProfile((p) => (p ? { ...p, preferred_language: lang } : p));
        await supabase.from("profiles").update({ preferred_language: lang }).eq("id", userId);
      }
    },
    [i18n, userId],
  );

  const updateFullName = useCallback(
    async (name: string) => {
      if (!userId) throw new Error("Not signed in");
      const { error } = await supabase.from("profiles").update({ full_name: name }).eq("id", userId);
      if (error) throw error;
      setProfile((p) => (p ? { ...p, full_name: name } : p));
    },
    [userId],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ session, profile, loading, setLanguage, updateFullName, signOut }),
    [session, profile, loading, setLanguage, updateFullName, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
