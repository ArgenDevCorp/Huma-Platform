/**
 * Events a browser kept in localStorage before company events moved to the database. They are
 * offered for a one-time import (never imported automatically: the old data was not tied to an
 * organization) and the key is cleared once the server confirms.
 */
import { companyEventInput, type CompanyEventInput } from "./schemas";
import { MAX_IMPORT } from "./types";

export const LEGACY_CALENDAR_KEY = "huma-calendar-events";

const LEGACY_KIND: Record<string, CompanyEventInput["kind"]> = {
  company: "company",
  birthday: "birthday",
  anniversary: "anniversary",
  firstMonth: "firstMonth",
  hire: "hire",
  ingreso: "hire",
  exit: "exit",
};

/** Valid events of a parsed legacy value (invalid entries are dropped), at most MAX_IMPORT. */
export function legacyEventsToImport(raw: unknown): CompanyEventInput[] {
  if (!Array.isArray(raw)) return [];
  const out: CompanyEventInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    const candidate = {
      title: typeof e.title === "string" ? e.title : "",
      kind: (typeof e.type === "string" && LEGACY_KIND[e.type]) || "company",
      startsOn: e.date,
      endsOn: typeof e.endDate === "string" && e.endDate !== e.date ? e.endDate : null,
      audience: typeof e.team === "string" ? e.team.slice(0, 120) : null,
    };
    const parsed = companyEventInput.safeParse(candidate);
    if (parsed.success) out.push(candidate as CompanyEventInput);
    if (out.length >= MAX_IMPORT) break;
  }
  return out;
}

/** Client only. Legacy events stored in this browser, already validated. */
export function readLegacyCalendarEvents(): CompanyEventInput[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LEGACY_CALENDAR_KEY);
    return raw ? legacyEventsToImport(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}
