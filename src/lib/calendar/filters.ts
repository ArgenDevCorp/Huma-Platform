/**
 * Calendar filters and day ordering (pure, shared by /dashboard/calendar and its tests).
 *
 * - Categories are "select to filter": nothing selected shows everything; selecting one or more
 *   shows only those. The selection lives in the URL (`?types=birthday,holiday`).
 * - The location filter (`?loc=<id>`) applies to every category: holidays by the locations where
 *   they apply (holidayCalendarEvents), people events and absences by the person's location.
 *   Company events and key dates have no location (they are company-wide), so they always show.
 * - Inside a day, holidays always go first.
 */

export const CALENDAR_EVENT_TYPES = [
  "holiday",
  "birthday",
  "anniversary",
  "firstMonth",
  "hire",
  "exit",
  "company",
  "absence",
  "blackout",
] as const;
export type CalendarEventType = (typeof CALENDAR_EVENT_TYPES)[number];

const TYPE_SET = new Set<string>(CALENDAR_EVENT_TYPES);

/** `?types=` value → valid, unique types in the canonical order (anything else is dropped). */
export function parseTypesParam(raw: unknown): CalendarEventType[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const asked = new Set(raw.split(",").map((s) => s.trim()));
  return CALENDAR_EVENT_TYPES.filter((t) => asked.has(t) && TYPE_SET.has(t));
}

/** Types → `?types=` value; undefined when nothing is selected (the URL stays clean). */
export function typesParam(types: readonly CalendarEventType[]): string | undefined {
  const clean = parseTypesParam(types.join(","));
  return clean.length ? clean.join(",") : undefined;
}

/** Selects or unselects one category. */
export function toggleTypeFilter(
  selected: readonly CalendarEventType[],
  type: CalendarEventType,
): CalendarEventType[] {
  const next = new Set(selected);
  if (next.has(type)) next.delete(type);
  else next.add(type);
  return CALENDAR_EVENT_TYPES.filter((t) => next.has(t));
}

/** Nothing selected = every category. */
export function typeVisible(
  selected: readonly CalendarEventType[],
  type: CalendarEventType,
): boolean {
  return selected.length === 0 || selected.includes(type);
}

/** `?loc=` value: a location id (uuid) or undefined. */
export function parseLocationParam(raw: unknown): string | undefined {
  return typeof raw === "string" && /^[0-9a-f-]{36}$/i.test(raw) ? raw : undefined;
}

/** Categories filtered by the person's location (they have one employee behind them). */
const PERSON_TYPES = new Set<CalendarEventType>([
  "birthday",
  "anniversary",
  "firstMonth",
  "hire",
  "exit",
  "absence",
]);

/**
 * Whether an event passes the location filter. Holidays are filtered upstream (by where they
 * apply); events stored by the company (any category, `auto` unset) and key dates are
 * company-wide; the generated people events follow the person's location.
 */
export function locationMatches(
  ev: { type: CalendarEventType; employeeId?: string | null; auto?: boolean },
  location: string | null | undefined,
  personLocation: (employeeId: string) => string | null | undefined,
): boolean {
  if (!location) return true;
  if (!ev.auto || !PERSON_TYPES.has(ev.type)) return true;
  return !!ev.employeeId && personLocation(ev.employeeId) === location;
}

/** One day's events with holidays first (stable otherwise). */
export function holidaysFirst<T extends { type: string }>(events: readonly T[]): T[] {
  return [
    ...events.filter((e) => e.type === "holiday"),
    ...events.filter((e) => e.type !== "holiday"),
  ];
}

/** Lists across days: by start date, holidays first inside each date (stable otherwise). */
export function byDateHolidaysFirst<T extends { type: string; date: string }>(
  events: readonly T[],
): T[] {
  return events
    .map((e, i) => ({ e, i }))
    .sort(
      (a, b) =>
        a.e.date.localeCompare(b.e.date) ||
        Number(b.e.type === "holiday") - Number(a.e.type === "holiday") ||
        a.i - b.i,
    )
    .map((x) => x.e);
}
