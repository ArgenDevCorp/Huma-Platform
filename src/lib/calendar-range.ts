// Pure date-range helpers for the calendar (ISO dates, YYYY-MM-DD; string order = date order).

type Ranged = { date: string; endDate?: string };

/** Last day of an event: its end date, or the start date for single-day events. */
export function eventEnd(e: Ranged): string {
  return e.endDate && e.endDate > e.date ? e.endDate : e.date;
}

/** True when the event touches any day of [from, to] (both inclusive). */
export function overlapsRange(e: Ranged, from: string, to: string): boolean {
  return e.date <= to && eventEnd(e) >= from;
}

/** True when the event is on `day` (multi-day events cover every day in between). */
export function coversDay(e: Ranged, day: string): boolean {
  return overlapsRange(e, day, day);
}

/** Years touched by [from, to], to ask yearly sources (birthdays, anniversaries) for each. */
export function yearsInRange(from: string, to: string): number[] {
  const out: number[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) out.push(y);
  return out;
}

/** ISO date plus `days` (calendar arithmetic in UTC, so no DST surprises). */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * `dates=` value of a Google Calendar all-day event. Google takes the end as exclusive, so the
 * last day is sent as the following day.
 */
export function googleCalendarDates(start: string, end?: string): string {
  const last = end && end > start ? end : start;
  return `${start.replace(/-/g, "")}/${addDays(last, 1).replace(/-/g, "")}`;
}
