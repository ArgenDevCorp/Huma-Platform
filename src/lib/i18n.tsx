import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Lightweight global i18n foundation.
 *
 * HOW OTHER SCREENS OPT IN (incremental migration):
 *   import { useT } from "@/lib/i18n";
 *   function MyScreen() {
 *     const { t } = useT();
 *     return <h1>{t("Resumen")}</h1>; // shows "Resumen" in es, "Overview" in en
 *   }
 *
 * Untranslated strings are safe: when lang === "es", t(key) returns the key
 * unchanged (Spanish is the source language), and when lang === "en" but the
 * key has no dictionary entry, t() falls back to the key (or the optional
 * `fallback` argument) so nothing ever breaks.
 *
 * This module is a plain module-level store (via useSyncExternalStore), so
 * no <Provider> wrapping is required anywhere — any component can just call
 * useT() and stay in sync with every other consumer.
 */

export type Lang = "es" | "en";

const LANG_KEY = "huma-lang";

const dictionary: Record<string, string> = {
  // Sidebar / nav
  "Resumen": "Overview",
  "Inicio": "Home",
  "Onboarding": "Onboarding",
  "Nómina": "Payroll",
  "Legajos": "Records",
  "Documentos": "Documents",
  "Offboarding": "Offboarding",
  "Calendarios": "Calendars",
  "Analytics": "Analytics",
  "Encuestas": "Surveys",
  "Plantillas": "Templates",
  "Administración": "Administration",
  "Ajustes": "Settings",
  "Salir": "Log out",
  "Admin de RRHH": "HR Admin",

  // Common UI words
  "Buscar": "Search",
  "Guardar": "Save",
  "Cancelar": "Cancel",
  "Eliminar": "Delete",
  "Editar": "Edit",
  "Ver": "View",
  "Descargar": "Download",
  "Nuevo": "New",
  "Filtros": "Filters",
  "Área": "Area",
  "País": "Country",
  "Puesto": "Position",
  "Estado": "Status",
  "Acciones": "Actions",
  "Fecha": "Date",
  "Nombre": "Name",
  "Correo": "Email",
  "Hoy": "Today",
  "Mañana": "Tomorrow",
  "Próximos 7 días": "Next 7 days",
  "Pendiente": "Pending",
  "Completado": "Completed",

  // Page titles
  "RESUMEN": "OVERVIEW",
  "ONBOARDING": "ONBOARDING",
  "NÓMINA": "PAYROLL",
  "LEGAJOS": "RECORDS",
  "DOCUMENTOS": "DOCUMENTS",
  "OFFBOARDING": "OFFBOARDING",
  "CALENDARIO": "CALENDAR",
  "ANALYTICS": "ANALYTICS",
  "ENCUESTAS": "SURVEYS",
  "PLANTILLAS": "TEMPLATES",
  "ADMINISTRACIÓN": "ADMINISTRATION",

  // Settings screen
  "AJUSTES": "SETTINGS",
  "Apariencia": "Appearance",
  "Modo claro": "Light mode",
  "Modo oscuro": "Dark mode",
  "Violetas oscuros y grises cálidos.": "Deep violets and warm grays.",
  "Fondos claros y colores HUMA.": "Light backgrounds and HUMA colors.",
  "Idioma": "Language",
  "Español": "Spanish",
  "English": "English",
  "Personalizar menú": "Customize menu",
  "Arrastrá los ítems para reordenar el menú lateral y usá el interruptor para mostrar u ocultar cada sección.":
    "Drag items to reorder the sidebar and use the switch to show or hide each section.",
  "Restaurar orden": "Restore default",
  "Nombre de la empresa": "Company name",
  "Se usa como iniciales si no cargás un logo del workspace.": "Used as initials when no workspace logo is uploaded.",
  "Logos": "Logos",
  "Logo del espacio de trabajo": "Workspace logo",
  "Logo institucional de la empresa": "Institutional logo",

  // KPI / section titles used across the dashboard
  "Empleados activos": "Active employees",
  "Nuevos ingresos": "New hires",
  "Bajas": "Departures",
  "Ausentismo": "Absenteeism",
  "Cumpleaños": "Birthdays",
  "Vencimientos": "Expirations",
  "Tareas pendientes": "Pending tasks",
  "Notificaciones": "Notifications",
  "Actividad reciente": "Recent activity",
  "Próximos eventos": "Upcoming events",
};

// ---- module-level store -----------------------------------------------

let currentLang: Lang = "es"; // safe SSR/first-render default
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
    window.dispatchEvent(new CustomEvent("huma:settings", { detail: { key: LANG_KEY, value: next } }));
  }
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined") {
    const onEvt = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.key === LANG_KEY && (detail.value === "en" || detail.value === "es") && detail.value !== currentLang) {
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
  return "es";
}

export function useT(): { lang: Lang; setLanguage: (lang: Lang) => void; t: (key: string, fallback?: string) => string } {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (key: string, fallback?: string) => {
      if (lang === "es") return key;
      return dictionary[key] ?? fallback ?? key;
    },
    [lang],
  );

  return { lang, setLanguage, t };
}
