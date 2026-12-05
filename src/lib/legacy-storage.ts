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
