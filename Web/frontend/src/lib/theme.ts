import { useSyncExternalStore } from "react";

/** Light, dark, or follow the operating system. Saved per browser, like the language. */
export type ThemePreference = "light" | "dark" | "system";

// Keep in sync with the inline script in index.html, which applies the theme before first paint.
const STORAGE_KEY = "mashoora.theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function stored(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

let preference: ThemePreference = stored();

function apply() {
  const dark = preference === "dark" || (preference === "system" && media.matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function setTheme(next: ThemePreference) {
  preference = next;
  try {
    if (next === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* private mode: the choice still applies for this visit */
  }
  apply();
  listeners.forEach((l) => l());
}

media.addEventListener("change", () => {
  if (preference === "system") apply();
  listeners.forEach((l) => l());
});

apply();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The saved preference and whether the page is currently dark. */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, () => preference);
  const isDark = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains("dark"));
  return { preference: pref, isDark, setTheme };
}
