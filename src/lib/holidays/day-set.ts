/**
 * Holiday engine (pure). TypeScript twin of private.org_days_off / private.employee_days_off
 * (supabase/migrations/20270104000000_holidays.sql and 20270104001000_labor_agreements.sql);
 * the parity cases live in docs/B17-DESIGN.md §6 and run in both day-set.test.ts and pgTAP.
 *
 * Days are handled internally as integers (days since 1970-01-01, UTC) so the ledger can call
 * these functions thousands of times per request without creating a Date per day.
 */
import type { DayOff, HolidayEntry, Region, TimeOffSettings } from "./types";

const DAY_MS = 86_400_000;

/** ISO date → days since 1970-01-01. */
export function dayNumber(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
}

/** Days since 1970-01-01 → ISO date. */
export function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** ISO weekday (1 = Monday … 7 = Sunday). 1970-01-01 was a Thursday. */
export function isoWeekday(day: number): number {
  return ((((day + 3) % 7) + 7) % 7) + 1;
}

/** Location jurisdiction as stored in `locations` (both null when unknown). */
export type LocationRegion = { countryCode: string | null; subdivisionCode: string | null };

/**
 * Region of a person or location (decision 6): the location's country and subdivision; a
 * location without subdivision in the company's default country takes the default
 * subdivision; no location (or a location without country) uses the company default; no
 * settings → `AR` without subdivision.
 */
export function resolveRegion(input: {
  location: LocationRegion | null;
  settings: Pick<TimeOffSettings, "defaultCountryCode" | "defaultSubdivisionCode"> | null;
}): Region {
  const country = input.settings?.defaultCountryCode ?? "AR";
  const sub = input.settings?.defaultSubdivisionCode ?? null;
  const loc = input.location;
  if (!loc || !loc.countryCode) return { countryCode: country, subdivisionCode: sub };
  if (loc.subdivisionCode) {
    return { countryCode: loc.countryCode, subdivisionCode: loc.subdivisionCode };
  }
  return {
    countryCode: loc.countryCode,
    subdivisionCode: loc.countryCode === country ? sub : null,
  };
}

/**
 * Days off that apply to one region / location / agreement (decisions 4, 5 and 7).
 * - Catalog holidays of the country (national) or of the region's subdivision always apply.
 * - Catalog non-working days apply when observed: the agreement's `non_working_days_off`
 *   wins when not null, then the per-date exception (`entry.observed`), then the company's
 *   `observeNonWorking`.
 * - Company days apply to the whole company or to their location; agreement days only with
 *   that agreement. Both are always days off (the kind is informative).
 * - When a date has both kinds, `holiday` wins.
 */
export function applicableDaysOff(input: {
  entries: readonly HolidayEntry[];
  region: Region;
  locationId: string | null;
  agreementId: string | null;
  observeNonWorking: boolean;
  agreementNonWorkingDaysOff?: boolean | null;
}): Map<string, DayOff> {
  const out = new Map<string, DayOff>();
  for (const e of input.entries) {
    if (!applies(e, input)) continue;
    const prev = out.get(e.date);
    if (!prev) {
      out.set(e.date, { date: e.date, kind: e.kind, names: [e.name] });
    } else {
      prev.names.push(e.name);
      if (e.kind === "holiday") prev.kind = "holiday";
    }
  }
  return out;
}

function applies(
  e: HolidayEntry,
  ctx: {
    region: Region;
    locationId: string | null;
    agreementId: string | null;
    observeNonWorking: boolean;
    agreementNonWorkingDaysOff?: boolean | null;
  },
): boolean {
  switch (e.scope) {
    case "national":
    case "subdivision": {
      if (e.countryCode !== ctx.region.countryCode) return false;
      if (e.subdivisionCode && e.subdivisionCode !== ctx.region.subdivisionCode) return false;
      if (e.kind === "holiday") return true;
      return ctx.agreementNonWorkingDaysOff ?? e.observed ?? ctx.observeNonWorking;
    }
    case "company":
      return e.locationId === null || e.locationId === ctx.locationId;
    case "agreement":
      return e.agreementId !== null && e.agreementId === ctx.agreementId;
  }
}

/** Set of off days as day numbers (fast membership for the counters below). */
export type DaySet = ReadonlySet<number>;

export function toDaySet(daysOff: Iterable<{ date: string }>): Set<number> {
  const set = new Set<number>();
  for (const d of daysOff) set.add(dayNumber(d.date));
  return set;
}

/** True when the day is one of `weekdays` (ISO 1..7) and not a day off. */
export function isBusinessDay(
  date: string | number,
  daysOff: DaySet,
  weekdays: readonly number[],
): boolean {
  const day = typeof date === "number" ? date : dayNumber(date);
  return weekdays.includes(isoWeekday(day)) && !daysOff.has(day);
}

export type DayCountUnit = "calendar" | "business";

/**
 * Days an absence counts in a unit (decision 15). Calendar days reproduce B13's `absenceDays`
 * (half day = 0.5, at least 0.5). Business days skip non-weekdays and days off; a half day only
 * subtracts when that day counts.
 */
export function countDays(
  absence: { startOn: string; endOn: string; halfDay: "none" | "start" | "end" | "both" },
  unit: DayCountUnit,
  daysOff: DaySet,
  weekdays: readonly number[],
): number {
  const start = dayNumber(absence.startOn);
  const end = dayNumber(absence.endOn);
  const halfStart = absence.halfDay === "start" || absence.halfDay === "both";
  const halfEnd = absence.halfDay === "end" || absence.halfDay === "both";
  if (unit === "calendar") {
    const days = end - start + 1;
    const half = (halfStart ? 0.5 : 0) + (halfEnd ? 0.5 : 0);
    return Math.max(0.5, days - half);
  }
  let total = 0;
  for (let d = start; d <= end; d++) {
    if (!isBusinessDay(d, daysOff, weekdays)) continue;
    let value = 1;
    if (d === start && halfStart) value -= 0.5;
    if (d === end && halfEnd) value -= 0.5;
    total += Math.max(0, value);
  }
  return total;
}

/** First business day on or after `date`. */
export function nextBusinessDay(
  date: string,
  daysOff: DaySet,
  weekdays: readonly number[],
): string {
  if (weekdays.length === 0) return date;
  let d = dayNumber(date);
  for (let i = 0; i < 400 && !isBusinessDay(d, daysOff, weekdays); i++) d++;
  return isoDate(d);
}
