import { useCallback, useEffect, useSyncExternalStore } from "react";
import { catalogs, type Lang } from "@/locales";

/**
 * Global i18n.
 *
 *   const { t } = useT();
 *   t("common.save")                   // looks up src/locales/<lang>/common.ts
 *   t("home.newsCount", { count: 3 })  // uses home.newsCount_one / home.newsCount_other
 *   t("records.sheet.heading", { name: "Ana" }) // "Legajo de {name}" -> "Legajo de Ana"
 *
 * Spanish is the source language. A key missing in English falls back to
 * Spanish, and a key missing everywhere returns the key itself, so a gap is
 * visible but never breaks rendering. Outside React use translate().
 *
 * The language lives in a module-level store (useSyncExternalStore), so no
 * provider is needed.
 */

export type { Lang };
export type TranslateVars = Record<string, string | number>;

const LANG_KEY = "huma-lang";
const pluralRules: Record<Lang, Intl.PluralRules> = {
  es: new Intl.PluralRules("es"),
  en: new Intl.PluralRules("en"),
};

function lookup(lang: Lang, key: string): string | undefined {
  return catalogs[lang][key] ?? catalogs.es[key];
}

export function translate(key: string, vars?: TranslateVars, lang: Lang = currentLang): string {
  let msg: string | undefined;
  if (vars && typeof vars.count === "number") {
    msg =
      lookup(lang, `${key}_${pluralRules[lang].select(vars.count)}`) ??
      lookup(lang, `${key}_other`);
  }
  msg ??= lookup(lang, key);
  if (msg === undefined) {
    if (import.meta.env.DEV) console.warn(`[i18n] missing key: ${key}`);
    return key;
  }
  if (!vars) return msg;
  return msg.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

// ---- module-level store -----------------------------------------------

/** Language of every server render (and of <html lang> before hydration). */
export const SERVER_LANG: Lang = "es";

let currentLang: Lang = SERVER_LANG; // safe SSR/first-render default
let hydrated = false;
const listeners = new Set<() => void>();

function readPersistedLang(): Lang {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    if (raw === "en" || raw === "es") return raw;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed === "en" || parsed === "es") return parsed;
    }
  } catch {}
  return "es";
}

function emit() {
  listeners.forEach((l) => l());
}

function setLanguage(next: Lang) {
  currentLang = next;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("huma:settings", { detail: { key: LANG_KEY, value: next } }),
    );
  }
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined") {
    const onEvt = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (
        detail?.key === LANG_KEY &&
        (detail.value === "en" || detail.value === "es") &&
        detail.value !== currentLang
      ) {
        currentLang = detail.value;
        listener();
      }
    };
    const onStorage = () => {
      const next = readPersistedLang();
      if (next !== currentLang) {
        currentLang = next;
        listener();
      }
    };
    window.addEventListener("huma:settings", onEvt);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("huma:settings", onEvt);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => listeners.delete(listener);
}

function getSnapshot(): Lang {
  // Hydrate once on the client, after mount-time calls (React only calls
  // getSnapshot on the client during render/commit, never during SSR).
  if (!hydrated) {
    hydrated = true;
    currentLang = readPersistedLang();
    if (typeof document !== "undefined") document.documentElement.lang = currentLang;
  }
  return currentLang;
}

function getServerSnapshot(): Lang {
  return SERVER_LANG;
}

export function useT(): {
  lang: Lang;
  setLanguage: (lang: Lang) => void;
  t: (key: string, vars?: TranslateVars) => string;
} {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback((key: string, vars?: TranslateVars) => translate(key, vars, lang), [lang]);

  return { lang, setLanguage, t };
}
