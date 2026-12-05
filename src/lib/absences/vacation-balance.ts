/**
 * Yearly vacation balance (docs/plan/B13-personas.md, decision 23). Pure: the server feeds it
 * the employee, the absences and the manual adjustments of the year.
 *
 * Rules (Argentine LCT, arts. 150 and 151) and the v1 assumptions — review them with your
 * accountant:
 * - Seniority is measured on December 31 of the year. Entitlement in calendar days:
 *   under 5 years → 14; 5 to under 10 → 21; 10 to under 20 → 28; 20 or more → 35.
 *   Boundary assumption (binding product decision): exactly 5, 10 or 20 years already gives
 *   the higher tier. A strict reading of art. 150 ("no exceda de 5 años") would keep 14 days at
 *   exactly 5 years; this is a known, documented difference.
 * - Art. 151: if the person worked less than half of the working days of the year, they get
 *   1 day per 20 days worked (rounded down). Approximation: working days are Monday to Friday
 *   (no holidays: they are not in the database yet), counted from the hire date (or January 1)
 *   to December 31 (or the exit date, when it falls in the year), without subtracting absences
 *   (which leaves count as worked depends on the collective agreement).
 * - Balance = entitlement + manual adjustments − calendar days of absences whose type counts
 *   against the balance and whose start falls in the year. A half day (first or last day)
 *   counts 0.5. Carry-over from previous years only through a manual adjustment.
 */

export type HalfDay = "none" | "start" | "end" | "both";

export type BalanceAbsence = {
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  countsAgainstBalance: boolean;
};

export type VacationBalance = {
  year: number;
  /** Whole years of seniority on December 31 (0 when hired that year). */
  seniorityYears: number;
  /** Days of the seniority tier (14/21/28/35). */
  tierDays: number;
  /** Days granted for the year (the tier or the art. 151 proportional value). */
  entitlement: number;
  /** True when art. 151 applied (less than half of the working days worked). */
  proportional: boolean;
  workedDays: number;
  adjustments: number;
  used: number;
  balance: number;
};

const DAY_MS = 86_400_000;

function toUtc(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

/** Inclusive calendar days between two ISO dates. */
export function calendarDays(startOn: string, endOn: string): number {
  return Math.round((toUtc(endOn) - toUtc(startOn)) / DAY_MS) + 1;
}

/** Monday-to-Friday days between two ISO dates, inclusive (0 if end < start). */
export function weekdaysBetween(startOn: string, endOn: string): number {
  const start = toUtc(startOn);
  const end = toUtc(endOn);
  if (end < start) return 0;
  const total = Math.round((end - start) / DAY_MS) + 1;
  const full = Math.floor(total / 7);
  let count = full * 5;
  const startDow = new Date(start).getUTCDay();
  for (let i = 0; i < total % 7; i++) {
    const dow = (startDow + i) % 7;
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

/** Days an absence takes from the balance: calendar days minus 0.5 per half day. */
export function absenceDays(a: Pick<BalanceAbsence, "startOn" | "endOn" | "halfDay">): number {
  const days = calendarDays(a.startOn, a.endOn);
  const half = a.halfDay === "both" ? 1 : a.halfDay === "none" ? 0 : 0.5;
  return Math.max(0.5, days - half);
}

/** Whole years between `hireDate` and `onDate` (birthday-style, Feb 29 → Feb 28 or Mar 1). */
export function wholeYears(hireDate: string, onDate: string): number {
  const [hy, hm, hd] = hireDate.split("-").map(Number);
  const [y, m, d] = onDate.split("-").map(Number);
  let years = y - hy;
  if (m < hm || (m === hm && d < hd)) years--;
  return Math.max(0, years);
}

export function tierDays(seniorityYears: number): number {
  if (seniorityYears >= 20) return 35;
  if (seniorityYears >= 10) return 28;
  if (seniorityYears >= 5) return 21;
  return 14;
}

export function vacationBalance(input: {
  year: number;
  hireDate: string;
  exitDate?: string | null;
  absences: readonly BalanceAbsence[];
  adjustments: readonly number[];
}): VacationBalance {
  const { year } = input;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const seniorityYears = input.hireDate <= yearEnd ? wholeYears(input.hireDate, yearEnd) : 0;
  const tier = tierDays(seniorityYears);

  const from = input.hireDate > yearStart ? input.hireDate : yearStart;
  const to = input.exitDate && input.exitDate < yearEnd ? input.exitDate : yearEnd;
  const workedDays = input.hireDate > yearEnd ? 0 : weekdaysBetween(from, to);
  const yearWorkingDays = weekdaysBetween(yearStart, yearEnd);
  const proportional = workedDays * 2 < yearWorkingDays;
  const entitlement = proportional ? Math.floor(workedDays / 20) : tier;

  const adjustments = round1(input.adjustments.reduce((sum, d) => sum + d, 0));
  const used = round1(
    input.absences
      .filter((a) => a.countsAgainstBalance && a.startOn >= yearStart && a.startOn <= yearEnd)
      .reduce((sum, a) => sum + absenceDays(a), 0),
  );
  return {
    year,
    seniorityYears,
    tierDays: tier,
    entitlement,
    proportional,
    workedDays,
    adjustments,
    used,
    balance: round1(entitlement + adjustments - used),
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export type BalanceCheck = {
  /** Days the requested absence takes from the balance. */
  requested: number;
  /** Balance available for this request (the absence being edited is given back). */
  available: number;
  exceeds: boolean;
};

/**
 * Client-side preview of a request against the yearly balance, using the same counting rule
 * as `vacationBalance` (calendar days, half day = 0.5). Decision: exceeding the balance is
 * allowed after an explicit confirmation (HR may advance days); the server does not block it.
 * `previous` is the absence being edited when it already counted against the same balance.
 */
export function checkAgainstBalance(input: {
  balance: number;
  request: Pick<BalanceAbsence, "startOn" | "endOn" | "halfDay">;
  previous?: Pick<BalanceAbsence, "startOn" | "endOn" | "halfDay"> | null;
}): BalanceCheck {
  const requested = absenceDays(input.request);
  const available = round1(input.balance + (input.previous ? absenceDays(input.previous) : 0));
  return { requested, available, exceeds: requested > available };
}
