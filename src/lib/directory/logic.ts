/**
 * Pure helpers of the portal directory and calendar: parsing the RPC payloads defensively,
 * search, the org chart view, contact links and the month grid. No React, unit tested.
 */
import { addDays } from "@/lib/org-today";
import { defaultCollapsed, expandTo, type OrgForest } from "@/lib/org-chart/tree";
import type { OrgChartPerson } from "@/lib/org-chart/types";
import {
  DEFAULT_DIRECTORY_FIELDS,
  DIRECTORY_FIELDS,
  type CalendarAbsence,
  type CalendarBirthday,
  type CalendarHoliday,
  type DirectoryContact,
  type DirectoryField,
  type DirectoryPerson,
  type DirectoryProfile,
  type DirectoryProfilePatch,
  type DirectorySettings,
  type PortalCalendar,
  type PersonalDirectoryField,
  type PortalDirectory,
  type WorkModality,
} from "./types";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MODALITIES: readonly WorkModality[] = ["on_site", "hybrid", "remote"];

export function parseDirectoryFields(
  v: unknown,
  fallback = DEFAULT_DIRECTORY_FIELDS,
): DirectoryField[] {
  if (!Array.isArray(v)) return [...fallback];
  const set = new Set(
    v.filter((x): x is DirectoryField => DIRECTORY_FIELDS.includes(x as DirectoryField)),
  );
  return DIRECTORY_FIELDS.filter((f) => set.has(f));
}

export function toDirectoryPerson(v: unknown): DirectoryPerson {
  const r = obj(v);
  const modality = MODALITIES.includes(r.modality as WorkModality)
    ? (r.modality as WorkModality)
    : null;
  const birthday = typeof r.birthday === "string" && MONTH_DAY.test(r.birthday) ? r.birthday : null;
  const languages = Array.isArray(r.languages)
    ? r.languages.filter((x): x is string => typeof x === "string" && x !== "")
    : null;
  return {
    id: str(r.id),
    firstName: str(r.firstName),
    lastName: str(r.lastName),
    position: strOrNull(r.position),
    managerId: strOrNull(r.managerId),
    managerName: strOrNull(r.managerName),
    department: strOrNull(r.department),
    office: strOrNull(r.office),
    modality,
    country: strOrNull(r.country),
    region: strOrNull(r.region),
    workEmail: strOrNull(r.workEmail),
    birthday,
    nationality: strOrNull(r.nationality),
    languages: languages && languages.length > 0 ? languages : null,
    whatsapp: strOrNull(r.whatsapp),
  };
}

export function toPortalDirectory(v: unknown): PortalDirectory {
  const r = obj(v);
  return {
    fields: parseDirectoryFields(r.fields),
    people: arr(r.people)
      .map(toDirectoryPerson)
      .filter((p) => p.id !== ""),
  };
}

export function toDirectoryProfile(v: unknown): DirectoryProfile {
  const r = obj(v);
  const entry = r.entry && typeof r.entry === "object" ? toDirectoryPerson(r.entry) : null;
  return {
    fields: parseDirectoryFields(r.fields),
    whatsapp: strOrNull(r.whatsapp),
    showBirthday: r.showBirthday === true,
    showNationality: r.showNationality === true,
    showLanguages: r.showLanguages === true,
    showWhatsapp: r.showWhatsapp === true,
    entry: entry && entry.id ? entry : null,
  };
}

export function toDirectorySettings(v: unknown): DirectorySettings {
  const r = obj(v);
  return {
    visibleFields: parseDirectoryFields(r.visibleFields),
    showAbsences: r.showAbsences !== false,
  };
}

export function toDirectoryContact(v: unknown): DirectoryContact {
  const r = obj(v);
  return {
    whatsapp: strOrNull(r.whatsapp),
    showBirthday: r.showBirthday === true,
    showNationality: r.showNationality === true,
    showLanguages: r.showLanguages === true,
    showWhatsapp: r.showWhatsapp === true,
  };
}

export function toPortalCalendar(v: unknown): PortalCalendar {
  const r = obj(v);
  const holidays: CalendarHoliday[] = arr(r.holidays)
    .map(obj)
    .filter((h) => ISO_DATE.test(str(h.date)))
    .map((h) => ({
      date: str(h.date),
      kind: h.kind === "non_working" ? "non_working" : "holiday",
      nameEs: strOrNull(h.nameEs),
      nameEn: strOrNull(h.nameEn),
    }));
  const birthdays: CalendarBirthday[] = arr(r.birthdays)
    .map(obj)
    .filter((b) => ISO_DATE.test(str(b.date)))
    .map((b) => ({
      employeeId: str(b.employeeId),
      firstName: str(b.firstName),
      lastName: str(b.lastName),
      date: str(b.date),
    }));
  const absences: CalendarAbsence[] = arr(r.absences)
    .map(obj)
    .filter((a) => ISO_DATE.test(str(a.startOn)) && ISO_DATE.test(str(a.endOn)))
    .map((a) => ({
      employeeId: str(a.employeeId),
      firstName: str(a.firstName),
      lastName: str(a.lastName),
      startOn: str(a.startOn),
      endOn: str(a.endOn),
    }));
  return {
    from: str(r.from),
    to: str(r.to),
    holidays,
    birthdays,
    absences,
    showAbsences: r.showAbsences !== false,
    absencesFrom: ISO_DATE.test(str(r.absencesFrom)) ? str(r.absencesFrom) : null,
    absencesTo: ISO_DATE.test(str(r.absencesTo)) ? str(r.absencesTo) : null,
  };
}

export const fullName = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim();

/** Lowercase without accents, for search. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Search by name, position, area or work email; optionally one area. */
export function filterDirectory(
  people: readonly DirectoryPerson[],
  query: string,
  department: string | null = null,
): DirectoryPerson[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  return people.filter((p) => {
    if (department && p.department !== department) return false;
    if (terms.length === 0) return true;
    const hay = fold(
      [fullName(p), p.position, p.department, p.workEmail].filter(Boolean).join(" "),
    );
    return terms.every((t) => hay.includes(t));
  });
}

/** Distinct areas of the listed people, sorted. */
export function directoryDepartments(people: readonly DirectoryPerson[]): string[] {
  return [...new Set(people.map((p) => p.department).filter((d): d is string => !!d))].sort(
    (a, b) => a.localeCompare(b, "es"),
  );
}

/** The org chart view needs the leader field: otherwise nobody's leader is known. */
export const canShowOrgChart = (fields: readonly DirectoryField[]) => fields.includes("leader");

/** Directory entries as org chart people (leaders only when listed, as the database returns). */
export function directoryOrgChart(people: readonly DirectoryPerson[]): OrgChartPerson[] {
  const ids = new Set(people.map((p) => p.id));
  return people.map((p) => ({
    id: p.id,
    fullName: fullName(p),
    position: p.position,
    departmentId: p.department ?? "",
    departmentName: p.department ?? "",
    location: p.office,
    managerId: p.managerId && ids.has(p.managerId) ? p.managerId : null,
  }));
}

/**
 * Collapsed set the portal org chart starts with: the top level only, opened down to the viewer
 * and their own reports, so a large company opens on "where am I" instead of a wide flat row.
 */
export function portalChartCollapsed(forest: OrgForest, viewerId: string | null): Set<string> {
  const base = defaultCollapsed(forest, 1);
  if (!viewerId || !forest.byId.has(viewerId)) return base;
  const next = expandTo(forest, base, viewerId);
  next.delete(viewerId);
  return next;
}

/** wa.me link for a WhatsApp number (digits only, with country code), or null. */
export function whatsappHref(number: string | null): string | null {
  if (!number) return null;
  const digits = number.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 20 ? `https://wa.me/${digits}` : null;
}

/** Same rule as the database check: optional +, digits, spaces, parentheses and dashes. */
export function isValidWhatsapp(value: string): boolean {
  return /^\+?[0-9][0-9 ()-]{5,23}$/.test(value.trim());
}

/** "15 de julio" / "July 15" for an MM-DD birthday (no year ever shown). */
export function birthdayLabel(mmdd: string, locale: "es" | "en"): string {
  const m = MONTH_DAY.exec(mmdd);
  if (!m) return "";
  const d = new Date(Date.UTC(2000, Number(m[1]) - 1, Number(m[2]), 12));
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(d);
}

/** First and last day of a month ("YYYY-MM"). */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const from = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { from, to: addDays(next, -1) };
}

/** Moves a "YYYY-MM" month by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

export type CalendarDay = {
  date: string;
  holidays: CalendarHoliday[];
  birthdays: CalendarBirthday[];
};

/** Days of the range with a holiday or a birthday, in date order. */
export function calendarAgenda(cal: PortalCalendar): CalendarDay[] {
  if (!ISO_DATE.test(cal.from) || !ISO_DATE.test(cal.to)) return [];
  const days = new Map<string, CalendarDay>();
  const day = (date: string) => {
    let d = days.get(date);
    if (!d) {
      d = { date, holidays: [], birthdays: [] };
      days.set(date, d);
    }
    return d;
  };
  const inRange = (date: string) => date >= cal.from && date <= cal.to;
  for (const h of cal.holidays) if (inRange(h.date)) day(h.date).holidays.push(h);
  for (const b of cal.birthdays) if (inRange(b.date)) day(b.date).birthdays.push(b);
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Absences that touch the range, by start date then name (who and dates only). */
export function absencesInRange(cal: PortalCalendar): CalendarAbsence[] {
  return cal.absences
    .filter((a) => a.startOn <= cal.to && a.endOn >= cal.from)
    .sort(
      (a, b) => a.startOn.localeCompare(b.startOn) || fullName(a).localeCompare(fullName(b), "es"),
    );
}

/** Names of the people out on `date`. */
export function outOn(cal: PortalCalendar, date: string): CalendarAbsence[] {
  return cal.absences.filter((a) => a.startOn <= date && a.endOn >= date);
}

/**
 * Whether the range shown falls outside the absence window the server returns (older than last
 * month or more than a year ahead): the page explains it instead of saying nobody is out.
 */
export function absencesOutsideWindow(cal: PortalCalendar): boolean {
  if (!cal.absencesFrom || !cal.absencesTo) return false;
  return cal.to < cal.absencesFrom || cal.from > cal.absencesTo;
}

/**
 * Whether the portal viewer already sees the directory, the calendar and the news: not an upcoming
 * hire, and an onboarding person only from the hire date (same rule as the database; an
 * offboarding person after the exit date gets the page's "not yet" state from the server).
 */
export function portalViewerListed(
  me: { stage: string; hireDate: string } | null | undefined,
  today: string,
): boolean {
  if (!me) return true;
  if (me.stage === "upcoming_hire") return false;
  if (me.stage === "onboarding") return me.hireDate <= today;
  return true;
}

/** Profile toggles and the entry field each one controls. */
export const PROFILE_TOGGLES = [
  { key: "showBirthday", field: "birthday" },
  { key: "showNationality", field: "nationality" },
  { key: "showLanguages", field: "languages" },
  { key: "showWhatsapp", field: "whatsapp" },
] as const satisfies ReadonlyArray<{
  key: keyof DirectoryProfilePatch;
  field: PersonalDirectoryField;
}>;
export type ProfileToggle = (typeof PROFILE_TOGGLES)[number];

/**
 * A field the person turned on and the company shows, but that colleagues still do not see because
 * the value is missing (no birth date, nationality or languages in the record, no WhatsApp).
 */
export function profileFieldMissing(profile: DirectoryProfile, toggle: ProfileToggle): boolean {
  if (!profile[toggle.key] || !profile.fields.includes(toggle.field)) return false;
  if (toggle.field === "whatsapp") return !profile.whatsapp;
  const value = profile.entry?.[toggle.field];
  return value === null || value === undefined || (Array.isArray(value) && value.length === 0);
}
