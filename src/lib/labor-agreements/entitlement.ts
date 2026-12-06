/**
 * Vacation entitlement of one period (decisions 12 and 16). Pure.
 *
 * - Seniority in whole years at `seniorityCutoff` of the year (art. 150); exactly 5, 10 or 20
 *   years already gives the higher tier (B13 product decision).
 * - Art. 151: if the person worked less than half of the year's working days, 1 day per
 *   `proportionalDivisor` worked (art. 153). Working days are the agreement's
 *   `businessWeekdays` (Monday to Friday with the LCT), WITHOUT subtracting holidays (the law
 *   counts them as working days); absences of types that do not count as worked
 *   (`nonWorkedDays`) are subtracted.
 */
import { wholeYears } from "../absences/vacation-balance";
import { dayNumber, isoWeekday } from "../holidays/day-set";
import type { AgreementRules, DayUnit, VacationTier } from "./types";

/** Days of `weekdays` between two ISO dates, inclusive (0 if end < start). */
export function weekdaysIn(startOn: string, endOn: string, weekdays: readonly number[]): number {
  const start = dayNumber(startOn);
  const end = dayNumber(endOn);
  if (end < start) return 0;
  const total = end - start + 1;
  const full = Math.floor(total / 7);
  let count = full * weekdays.length;
  const startDow = isoWeekday(start);
  for (let i = 0; i < total % 7; i++) {
    const dow = ((startDow - 1 + i) % 7) + 1;
    if (weekdays.includes(dow)) count++;
  }
  return count;
}

export function tierFor(tiers: readonly VacationTier[], seniorityYears: number): VacationTier {
  let tier = tiers[0];
  for (const t of tiers) if (t.minYears <= seniorityYears) tier = t;
  return tier;
}

export type Entitlement = {
  seniorityYears: number;
  tier: VacationTier;
  days: number;
  unit: DayUnit;
  proportional: boolean;
  workedDays: number;
};

export function vacationEntitlement(input: {
  rules: Pick<
    AgreementRules,
    "tiers" | "seniorityCutoff" | "proportionalDivisor" | "businessWeekdays"
  >;
  seniorityStart: string;
  exitDate?: string | null;
  year: number;
  nonWorkedDays?: number;
}): Entitlement {
  const { rules, year } = input;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const cutoff = `${year}-${rules.seniorityCutoff}`;
  const seniorityYears =
    input.seniorityStart <= cutoff ? wholeYears(input.seniorityStart, cutoff) : 0;
  const tier = tierFor(rules.tiers, seniorityYears);

  const employed =
    input.seniorityStart <= yearEnd && !(input.exitDate && input.exitDate < yearStart);
  const from = input.seniorityStart > yearStart ? input.seniorityStart : yearStart;
  const to = input.exitDate && input.exitDate < yearEnd ? input.exitDate : yearEnd;
  const workedDays = employed
    ? Math.max(0, weekdaysIn(from, to, rules.businessWeekdays) - (input.nonWorkedDays ?? 0))
    : 0;
  const yearWorkingDays = weekdaysIn(yearStart, yearEnd, rules.businessWeekdays);
  // Same as B13: a year without employment is "proportional" with 0 worked days.
  const proportional = rules.proportionalDivisor !== null && workedDays * 2 < yearWorkingDays;
  const days = !employed
    ? 0
    : proportional
      ? Math.floor(workedDays / (rules.proportionalDivisor as number))
      : tier.days;
  return { seniorityYears, tier, days, unit: tier.unit, proportional, workedDays };
}
