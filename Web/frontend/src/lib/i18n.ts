import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import ar from "@/locales/ar.json";
import en from "@/locales/en.json";
import type { Language } from "./types";

// Interface language only (FR-A4). Documents and AI output always stay Arabic.
const STORAGE_KEY = "mashoora.lang";

function storedLanguage(): Language | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "ar" || value === "en" ? value : null;
  } catch {
    return null;
  }
}

export function hasExplicitLanguage(): boolean {
  return storedLanguage() !== null;
}

export function rememberLanguage(lang: Language) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* private mode: the choice still applies for this visit */
  }
}

function applyDirection(lang: string) {
  const dir = lang === "ar" ? "rtl" : "ltr";
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
  document.title = lang === "ar" ? "مشورة · Mashoora" : "Mashoora · مشورة";
}

void i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: en } },
  lng: storedLanguage() ?? "ar",
  fallbackLng: "ar",
  interpolation: { escapeValue: false },
  returnNull: false,
});

applyDirection(i18n.language);
i18n.on("languageChanged", applyDirection);

export default i18n;
