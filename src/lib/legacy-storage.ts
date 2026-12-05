/**
 * Pre-B2 localStorage keys whose content now lives in the database (design 6.1). They held
 * name-keyed demo data that was not tenant-scoped, so they are dropped, not migrated.
 */
const LEGACY_PEOPLE_KEYS = [
  "huma-people-store",
  "huma-onboarding-checklists",
  "huma-offboarding-checklists",
] as const;

/** Client only; safe to call more than once. */
export function clearLegacyPeopleStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_PEOPLE_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage can be unavailable (private mode, blocked cookies): nothing to clean then.
  }
}

/**
 * Pre-B3 browser stores of records files, preboarding uploads, custom folders and documents
 * (B3 design 4.5). Demo data, not tenant-scoped: dropped, not migrated.
 */
const LEGACY_FILE_KEYS = [
  "huma-legajo-docs",
  "huma-preboarding-uploads",
  "huma-legajo-folders",
  "huma-documents",
] as const;
const LEGACY_FILE_DB = "huma-files";

/** Client only; safe to call more than once. Called from the dashboard shell. */
export function clearLegacyFileStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_FILE_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clean.
  }
  try {
    window.indexedDB?.deleteDatabase(LEGACY_FILE_DB);
  } catch {
    // IndexedDB unavailable or blocked: nothing to clean.
  }
}

/**
 * Pre-B9 browser copies of company settings and the demo admin list (B9 T5). The company's
 * display name and logo now come from the organization; the admin list from the members.
 */
const LEGACY_ADMIN_KEYS = [
  "huma-company-name",
  "huma-workspace-logo",
  "huma-institutional-logo",
  "huma-admin-people",
] as const;

/** Client only; safe to call more than once. Called from the dashboard shell. */
export function clearLegacyAdminStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_ADMIN_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clean.
  }
}

/**
 * Pre-B4 browser copy of the mail templates (B4 T5). Templates now live in `email_templates`
 * per organization; the old list was not tenant-scoped, so it is dropped, not migrated.
 */
const LEGACY_TEMPLATE_KEYS = ["huma-email-templates"] as const;

/** Client only; safe to call more than once. Called from the templates screen. */
export function clearLegacyTemplateStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_TEMPLATE_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clean.
  }
}

/**
 * Pre-B5 browser copies of survey templates, launched campaigns and generated results (B5 T4).
 * Surveys now live in the database per organization; the old data was demo data, dropped.
 */
const LEGACY_SURVEY_KEYS = [
  "huma-survey-templates-v2",
  "huma-surveys-launched",
  "huma-surveys-finished",
] as const;

/** Client only; safe to call more than once. Called from the surveys screen. */
export function clearLegacySurveyStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_SURVEY_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clean.
  }
}

/** Pre-B5 browser copy of the Analytics goals (B5 T5): now in `analytics_goals` per organization. */
const LEGACY_ANALYTICS_KEYS = ["huma-analytics-goals"] as const;

/** Client only; safe to call more than once. Called from the Analytics screen. */
export function clearLegacyAnalyticsStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_ANALYTICS_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clean.
  }
}

/**
 * Pre-database browser copy of the Calendar's company events. Unlike the other legacy stores it
 * is offered for a one-time import first (src/lib/calendar/legacy.ts); it is cleared only after
 * the server confirms the import.
 */
const LEGACY_CALENDAR_KEYS = ["huma-calendar-events"] as const;

/** Client only; safe to call more than once. Called from the Calendar after an import. */
export function clearLegacyCalendarStorage() {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_CALENDAR_KEYS) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to clean.
  }
}
