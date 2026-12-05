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
