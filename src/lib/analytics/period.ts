// Period filter of the analytics page: quick presets, the month / year selects and validation.
// Every date is an ISO day (YYYY-MM-DD) in the organization's calendar; `today` comes from
// useOrgToday(). The server (public.analytics_people) takes one contiguous [from, to] range:
// the annualized turnover, the previous period and the same period last year all depend on its
// two ends and its length, so non-contiguous months cannot be added up here (single select).

export const PERIOD_PRESETS = ["thisMonth", "last3", "last6", "last12", "thisYear"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export type PeriodRange = { from: string; to: string };

/** First year offered by the year select and the calendar. */
export const FIRST_PERIOD_YEAR = 2019;

const pad = (n: number) => String(n).padStart(2, "0");
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Last day of month `m` (1 to 12) of year `y`. */
export function endOfMonth(y: number, m: number): string {
  return `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`;
}

/** `date` plus one day. */
function nextDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * `date` minus `months` months, with the day clamped to the end of the target month
 * (31 May minus 3 months is 28 Feb, never 3 March).
 */
export function minusMonths(date: string, months: number): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const total = y * 12 + (m - 1) - months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  return `${ty}-${pad(tm)}-${pad(Math.min(d, daysInMonth(ty, tm)))}`;
}

/**
 * First day of the rolling `months` months that end on `today`. Two candidates, the later wins:
 * - the day after (today minus N months), clamped: 15 Jun → 16 Mar, 30 May → 1 Mar;
 * - (the day after today) minus N months: on the last day of a month it gives whole months,
 *   30 Jun → 1 Apr and 28 Feb → 1 Sep (6 months), where the first one would add a day of a
 *   fourth or seventh month (31 Mar, 31 Aug).
 * Taking the later one never adds a day and keeps the start moving forward with `today`.
 */
function rollingStart(today: string, months: number): string {
  const a = nextDay(minusMonths(today, months));
  const b = minusMonths(nextDay(today), months);
  return a > b ? a : b;
}

/**
 * Range of a preset, always ending today:
 * - thisMonth: from the 1st of the current month;
 * - last3 / last6 / last12: the rolling N months that end today (see `rollingStart`: 31 May →
 *   1 Mar to 31 May, 30 Jun → 1 Apr to 30 Jun, 15 Jun → 16 Mar to 15 Jun);
 * - thisYear: from 1 January.
 */
export function presetRange(preset: PeriodPreset, today: string): PeriodRange {
  switch (preset) {
    case "thisMonth":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "thisYear":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "last3":
      return { from: rollingStart(today, 3), to: today };
    case "last6":
      return { from: rollingStart(today, 6), to: today };
    case "last12":
      return { from: rollingStart(today, 12), to: today };
  }
}

/** The preset whose range is exactly [from, to], or null. */
export function activePreset(range: PeriodRange, today: string): PeriodPreset | null {
  return (
    PERIOD_PRESETS.find((p) => {
      const r = presetRange(p, today);
      return r.from === range.from && r.to === range.to;
    }) ?? null
  );
}

/** A valid period: both days set, from ≤ to ≤ today and not before the first year. */
export function isValidPeriod(range: Partial<PeriodRange>, today: string): range is PeriodRange {
  const { from, to } = range;
  if (!from || !to) return false;
  return from >= `${FIRST_PERIOD_YEAR}-01-01` && from <= to && to <= today;
}

/** Month select value: "all" (whole year) or "1".."12". */
export type MonthValue = "all" | `${number}`;

/**
 * Range of the month / year selects: the whole month (or year when `month` is "all"), cut at
 * today. Null when it starts after today (a month that has not begun yet).
 */
export function monthYearRange(year: number, month: MonthValue, today: string): PeriodRange | null {
  const from = month === "all" ? `${year}-01-01` : `${year}-${pad(Number(month))}-01`;
  const end = month === "all" ? `${year}-12-31` : endOfMonth(year, Number(month));
  if (from > today) return null;
  return { from, to: end > today ? today : end };
}

/**
 * What the month and year selects show for a period: the month and year it covers exactly
 * (as `monthYearRange` builds it), or nulls for a custom range (the selects show their
 * placeholder instead of a value that no longer matches the data).
 */
export function monthYearOf(
  range: PeriodRange,
  today: string,
): { year: string | null; month: MonthValue | null } {
  const y = Number(range.from.slice(0, 4));
  const whole = monthYearRange(y, "all", today);
  if (whole && whole.from === range.from && whole.to === range.to)
    return { year: String(y), month: "all" };
  const m = Number(range.from.slice(5, 7));
  const one = monthYearRange(y, String(m) as MonthValue, today);
  if (one && one.from === range.from && one.to === range.to)
    return { year: String(y), month: String(m) as MonthValue };
  return { year: null, month: null };
}

/** Years of the year select, newest first. */
export function periodYears(today: string): number[] {
  const last = Number(today.slice(0, 4));
  return Array.from({ length: last - FIRST_PERIOD_YEAR + 1 }, (_, i) => last - i);
}

/**
 * Range after a change in the month or year select. A month that has not begun in the chosen
 * year falls back to that whole year (so far).
 */
export function rangeForSelects(year: number, month: MonthValue, today: string): PeriodRange {
  return (
    monthYearRange(year, month, today) ??
    monthYearRange(year, "all", today) ??
    presetRange("thisYear", today)
  );
}

/**
 * Range calendar click: the first click starts a range, the second closes it (in either order),
 * and a click on a complete range starts a new one, so the first day can always be moved.
 */
export function nextRangeDraft(draft: Partial<PeriodRange>, clicked: string): Partial<PeriodRange> {
  if (!draft.from || draft.to) return { from: clicked, to: undefined };
  return clicked < draft.from
    ? { from: clicked, to: draft.from }
    : { from: draft.from, to: clicked };
}
