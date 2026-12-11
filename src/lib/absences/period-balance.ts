/**
 * Vacation balance by period for one person (B17 T7, decisions 12 to 20). Pure: glues the
 * time-off context (days off and agreement by date), the entitlement of each period
 * (`vacationEntitlement`) and the ledger (`vacationLedger`). The server feeds it the rows it read
 * with the user's token; B14's portal can feed it the rows of `vacation_balance_inputs`.
 */
import { countDays, dayNumber, isBusinessDay, isoDate, type DaySet } from "../holidays/day-set";
import { vacationEntitlement } from "../labor-agreements/entitlement";
import {
  vacationLedger,
  type LedgerAdjustment,
  type LedgerPeriod,
  type LedgerResult,
} from "../labor-agreements/ledger";
import { LCT_RULES } from "../labor-agreements/templates";
import type { AgreementRules, DayUnit, LaborAgreement } from "../labor-agreements/types";
import type { HalfDay } from "./vacation-balance";

export type PersonAbsence = {
  id: string;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  /** The type counts against the vacation balance. */
  countsAgainstBalance: boolean;
  /** False for unjustified absences or suspensions (art. 152, decision 16). */
  countsAsWorked: boolean;
};

export type PersonInput = {
  hireDate: string;
  exitDate: string | null;
  /** Agreement in force on a date (null = none: LCT rules). */
  agreementOn: (on: string) => LaborAgreement | null;
  daysOff: DaySet;
  /** Years without catalog rows for the person's country in a range (decision 2). */
  missingCatalog: (from: string, to: string) => number[];
};

export type PeriodMeta = {
  year: number;
  agreement: LaborAgreement | null;
  rules: AgreementRules;
  seniorityYears: number;
  unit: DayUnit;
  /** Business-day period whose range has a year without catalog (decision 2). */
  holidaysMissing: boolean;
};

export type PersonLedger = LedgerResult & { meta: PeriodMeta[] };

/**
 * Days not worked per year and ISO weekday (index 1..7; 0 unused), already clipped to the
 * employment of the year, half days and overlaps applied. `vacation_balance_inputs` returns this
 * instead of the dated rows of unjustified absences or suspensions (data minimization).
 */
export type NonWorkedByYear = ReadonlyMap<number, readonly number[]>;

const rulesOf = (a: LaborAgreement | null): AgreementRules => a?.rules ?? LCT_RULES;

/**
 * Weekdays of `weekdays` in [from, to] covered by absences that do not count as worked (half
 * day = 0.5). Days off are not subtracted (art. 151 counts weekdays, see "Correcciones").
 */
export function nonWorkedDays(
  absences: readonly PersonAbsence[],
  from: string,
  to: string,
  weekdays: readonly number[],
): number {
  if (to < from) return 0;
  const lo = dayNumber(from);
  const hi = dayNumber(to);
  const seen = new Map<number, number>();
  const none = new Set<number>();
  for (const a of absences) {
    if (a.countsAsWorked) continue;
    const s = dayNumber(a.startOn);
    const e = dayNumber(a.endOn);
    for (let d = Math.max(s, lo); d <= Math.min(e, hi); d++) {
      if (!isBusinessDay(d, none, weekdays)) continue;
      let v = 1;
      if (d === s && (a.halfDay === "start" || a.halfDay === "both")) v -= 0.5;
      if (d === e && (a.halfDay === "end" || a.halfDay === "both")) v -= 0.5;
      seen.set(d, Math.min(1, (seen.get(d) ?? 0) + Math.max(0, v)));
    }
  }
  let total = 0;
  for (const v of seen.values()) total += v;
  return total;
}

/**
 * Agreement, rules and entitlement unit of the period `year` (agreement in force at the end of the
 * year or at the exit date; tier by seniority at `seniorityCutoff`). The ledger, the request
 * preview and `private.absence_request_days` (SQL) pick the unit the same way.
 */
export function periodRule(
  person: Pick<PersonInput, "hireDate" | "exitDate" | "agreementOn">,
  year: number,
): { agreement: LaborAgreement | null; rules: AgreementRules; unit: DayUnit } {
  const yearEnd = `${year}-12-31`;
  const cutoff = person.exitDate && person.exitDate < yearEnd ? person.exitDate : yearEnd;
  const agreement = person.agreementOn(cutoff);
  const rules = rulesOf(agreement);
  const unit = vacationEntitlement({
    rules,
    seniorityStart: person.hireDate,
    exitDate: person.exitDate,
    year,
  }).unit;
  return { agreement, rules, unit };
}

/** Ledger of one person from `ledgerStart` to `toYear` (decision 19: never skips periods). */
export function personLedger(input: {
  person: PersonInput;
  absences: readonly PersonAbsence[];
  adjustments: readonly LedgerAdjustment[];
  ledgerStart: number;
  toYear: number;
  today: string;
  excludeAbsenceId?: string | null;
  /** When present, replaces the absences that do not count as worked for art. 151. */
  nonWorkedByYear?: NonWorkedByYear;
}): PersonLedger {
  const { person } = input;
  const meta: PeriodMeta[] = [];
  const periods = [];
  for (let year = input.ledgerStart; year <= input.toYear; year++) {
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;
    if (person.hireDate > yearEnd) continue;
    if (person.exitDate && person.exitDate < yearStart) continue;
    const cutoff = person.exitDate && person.exitDate < yearEnd ? person.exitDate : yearEnd;
    const agreement = person.agreementOn(cutoff);
    const rules = rulesOf(agreement);
    const from = person.hireDate > yearStart ? person.hireDate : yearStart;
    const ent = vacationEntitlement({
      rules,
      seniorityStart: person.hireDate,
      exitDate: person.exitDate,
      year,
      nonWorkedDays: input.nonWorkedByYear
        ? rules.businessWeekdays.reduce(
            (acc, wd) => acc + (input.nonWorkedByYear?.get(year)?.[wd] ?? 0),
            0,
          )
        : nonWorkedDays(
            input.absences.filter((a) => a.id !== input.excludeAbsenceId),
            from,
            cutoff,
            rules.businessWeekdays,
          ),
    });
    meta.push({
      year,
      agreement,
      rules,
      seniorityYears: ent.seniorityYears,
      unit: ent.unit,
      holidaysMissing:
        ent.unit === "business" &&
        person.missingCatalog(yearStart, `${year + 1}-${rules.expiryMonthDay}`).length > 0,
    });
    periods.push({
      year,
      agreementId: agreement?.id ?? null,
      unit: ent.unit,
      weekdays: rules.businessWeekdays,
      entitlement: ent.days,
      proportional: ent.proportional,
      windowStart: rules.windowStart,
      windowEnd: rules.windowEnd,
      expires: rules.expires,
      expiryMonthDay: rules.expiryMonthDay,
      carryoverMaxRatio: rules.carryoverMaxRatio,
    });
  }
  const result = vacationLedger({
    periods,
    absences: input.absences.filter((a) => a.countsAgainstBalance),
    adjustments: input.adjustments,
    counts: (day, unit, weekdays) =>
      unit === "calendar" || isBusinessDay(day, person.daysOff, weekdays),
    today: input.today,
    ledgerStart: input.ledgerStart,
    excludeAbsenceId: input.excludeAbsenceId,
  });
  return { ...result, meta };
}

export type PreviewHoliday = { date: string; name: string; kind: "holiday" | "nonWorking" };

export type DayCountPreview = {
  calendarDays: number;
  businessDays: number;
  holidays: PreviewHoliday[];
};

/** Calendar and business days of a range for a person, and the days off inside it. */
export function countRange(input: {
  request: { startOn: string; endOn: string; halfDay: HalfDay };
  daysOff: DaySet;
  names: ReadonlyMap<string, { kind: "holiday" | "nonWorking"; names: string[] }>;
  weekdays: readonly number[];
}): DayCountPreview {
  const holidays: PreviewHoliday[] = [];
  for (let d = dayNumber(input.request.startOn); d <= dayNumber(input.request.endOn); d++) {
    if (!input.daysOff.has(d)) continue;
    const date = isoDate(d);
    const off = input.names.get(date);
    holidays.push({ date, name: off?.names.join(" · ") ?? "", kind: off?.kind ?? "holiday" });
  }
  return {
    calendarDays: countDays(input.request, "calendar", input.daysOff, input.weekdays),
    businessDays: countDays(input.request, "business", input.daysOff, input.weekdays),
    holidays,
  };
}

export type PreviewImputation = { year: number; days: number; unit: DayUnit };

/**
 * What a request takes from the balance: the ledger with and without it (decision 20). Returns
 * the imputations of the request, the balance of the first period it touches before and after,
 * and whether it is an advance or exceeds the balance.
 */
export function previewAgainstLedger(input: {
  person: PersonInput;
  absences: readonly PersonAbsence[];
  adjustments: readonly LedgerAdjustment[];
  ledgerStart: number;
  today: string;
  request: { startOn: string; endOn: string; halfDay: HalfDay };
  excludeAbsenceId: string | null;
  nonWorkedByYear?: NonWorkedByYear;
}): {
  imputations: PreviewImputation[];
  balance: { year: number; before: number; after: number; unit: DayUnit } | null;
  advance: boolean;
  exceeds: boolean;
} {
  const toYear = Math.max(Number(input.request.endOn.slice(0, 4)), input.ledgerStart);
  const base = personLedger({ ...input, toYear, excludeAbsenceId: input.excludeAbsenceId });
  const previewId = "\u0000preview";
  const withRequest = personLedger({
    ...input,
    toYear,
    excludeAbsenceId: input.excludeAbsenceId,
    absences: [
      ...input.absences,
      {
        id: previewId,
        ...input.request,
        countsAgainstBalance: true,
        countsAsWorked: true,
      },
    ],
  });
  const imps = withRequest.imputations.filter((i) => i.absenceId === previewId);
  const byKey = new Map<string, PreviewImputation>();
  for (const i of imps) {
    const k = `${i.year}|${i.unit}`;
    const prev = byKey.get(k);
    if (prev) prev.days = Math.round((prev.days + i.days) * 100) / 100;
    else byKey.set(k, { year: i.year, days: i.days, unit: i.unit });
  }
  const imputations = [...byKey.values()].sort((a, b) => a.year - b.year);
  const firstYear = imputations[0]?.year;
  const find = (r: PersonLedger, y: number): LedgerPeriod | undefined =>
    r.periods.find((p) => p.year === y);
  const before = firstYear !== undefined ? find(base, firstYear) : undefined;
  const after = firstYear !== undefined ? find(withRequest, firstYear) : undefined;
  const advance = withRequest.periods.some(
    (p) => p.usedInAdvance > (find(base, p.year)?.usedInAdvance ?? 0),
  );
  const exceeds = withRequest.periods.some(
    (p) => p.balance < 0 && p.balance < (find(base, p.year)?.balance ?? 0),
  );
  return {
    imputations,
    balance:
      before && after
        ? { year: before.year, before: before.balance, after: after.balance, unit: before.unit }
        : null,
    advance,
    exceeds,
  };
}

/**
 * Who gets a row in Saldos de vacaciones for `year`: people employed at some point of that
 * year. PL-04: a cancelled hire never worked here (its exit date is the planned hire date).
 */
export function inBalancesYear(
  person: { hireDate: string; exitDate: string | null; hireCancelled: boolean },
  year: number,
): boolean {
  return (
    !person.hireCancelled &&
    person.hireDate <= `${year}-12-31` &&
    (!person.exitDate || person.exitDate >= `${year}-01-01`)
  );
}
