/**
 * Vacation ledger by period (decisions 12, 14, 15, 18 and 19). Pure: the server feeds it the
 * periods (entitlement and rules of the agreement in force on the cutoff), the absences that
 * count against the balance, the manual adjustments and a `counts` callback built from the
 * person's days off (T1), so this module does not depend on the holiday engine.
 *
 * Algorithm:
 * - Runs from `ledgerStart` without skipping periods; absences before January 1 of that year
 *   are ignored (decision 18).
 * - Absences in (startOn, id) order, day by day. Before imputing day D, the expirations dated
 *   before D are applied; at the end, only those already past (< today).
 * - Each day goes to the oldest open period with balance; inside a period the carry-over is used
 *   first, counted in the unit of its origin period. A day counts when the unit is `calendar`,
 *   or `business` and the day is a business day for the person (`counts`). Half day = 0.5.
 * - On expiry, up to floor((ratio × entitlement + 0.01) × 2) / 2 of what is left of the period's
 *   own days carries over to the next period (unless the next period has an `opening` or
 *   `carryover` adjustment, or the agreement does not expire); the carry-over never carries
 *   again; the rest expires.
 * - With no balance anywhere, the day goes to the newest available period (negative balance).
 */
import { dayNumber } from "../holidays/day-set";
import type { AdjustmentKind, DayUnit } from "./types";

export type LedgerPeriodInput = {
  year: number;
  agreementId: string | null;
  unit: DayUnit;
  /** Business weekdays of the period's agreement (ISO 1..7). */
  weekdays: readonly number[];
  entitlement: number;
  proportional: boolean;
  windowStart: string;
  windowEnd: string;
  expires: boolean;
  expiryMonthDay: string;
  carryoverMaxRatio: number;
};

export type LedgerAbsence = {
  id: string;
  startOn: string;
  endOn: string;
  halfDay: "none" | "start" | "end" | "both";
};

export type LedgerAdjustment = { year: number; days: number; kind: AdjustmentKind };

/** Whether day `day` (days since 1970-01-01) counts in `unit` with `weekdays`. */
export type CountsFn = (day: number, unit: DayUnit, weekdays: readonly number[]) => boolean;

export type LedgerPeriod = {
  year: number;
  unit: DayUnit;
  agreementId: string | null;
  entitlement: number;
  proportional: boolean;
  adjustments: number;
  carriedIn: { days: number; unit: DayUnit } | null;
  /** Days of the period's own pool (entitlement + adjustments) used, in its unit. */
  used: number;
  /** Days of the carry-over used, in the carry-over's unit. */
  usedFromCarry: number;
  /** Own days used before the period's window starts. */
  usedInAdvance: number;
  /** Expired days (only once the expiry date is past). */
  expired: number;
  /** Would expire on `expiresOn` if not used (expiry not reached yet but already projected). */
  expiring: number;
  carriedOut: number;
  /** True when `carriedOut` is projected (expiry date not reached yet). */
  carryoverProjected: boolean;
  /** The period has an `opening` or `carryover` adjustment: no automatic carry-over in. */
  autoCarryoverSuppressed: boolean;
  balance: number;
  windowStart: string;
  windowEnd: string;
  expiresOn: string | null;
  status: "upcoming" | "open" | "expired";
};

export type LedgerImputation = {
  absenceId: string;
  year: number;
  days: number;
  unit: DayUnit;
  fromCarry: boolean;
};

export type LedgerResult = {
  periods: LedgerPeriod[];
  imputations: LedgerImputation[];
  /** Days that found no period at all (before the first period or after the last). */
  unassigned: number;
};

type State = {
  input: LedgerPeriodInput;
  out: LedgerPeriod;
  own: number;
  carry: number;
  carryUnit: DayUnit;
  carryWeekdays: readonly number[];
  start: number;
  windowStartDay: number;
  expiryDay: number | null;
  expiryApplied: boolean;
};

const round = (n: number) => Math.round(n * 100) / 100;

/** Carry-over cap of decision 12: ratio × entitlement, down to half a day with 0.01 tolerance. */
export function carryoverCap(ratio: number, entitlement: number): number {
  return Math.max(0, Math.floor((ratio * entitlement + 0.01) * 2) / 2);
}

export function vacationLedger(input: {
  periods: readonly LedgerPeriodInput[];
  absences: readonly LedgerAbsence[];
  adjustments: readonly LedgerAdjustment[];
  counts: CountsFn;
  today: string;
  ledgerStart: number;
  excludeAbsenceId?: string | null;
}): LedgerResult {
  const today = dayNumber(input.today);
  const periods = [...input.periods]
    .filter((p) => p.year >= input.ledgerStart)
    .sort((a, b) => a.year - b.year);

  const states: State[] = periods.map((p) => {
    const adj = input.adjustments.filter((a) => a.year === p.year);
    const adjustments = round(adj.reduce((s, a) => s + a.days, 0));
    const suppressed = adj.some((a) => a.kind === "opening" || a.kind === "carryover");
    const windowStart = `${p.year}-${p.windowStart}`;
    const windowEnd = `${p.windowEnd >= p.windowStart ? p.year : p.year + 1}-${p.windowEnd}`;
    const expiresOn = p.expires ? `${p.year + 1}-${p.expiryMonthDay}` : null;
    return {
      input: p,
      own: p.entitlement + adjustments,
      carry: 0,
      carryUnit: p.unit,
      carryWeekdays: p.weekdays,
      start: dayNumber(`${p.year}-01-01`),
      windowStartDay: dayNumber(windowStart),
      expiryDay: expiresOn ? dayNumber(expiresOn) : null,
      expiryApplied: false,
      out: {
        year: p.year,
        unit: p.unit,
        agreementId: p.agreementId,
        entitlement: p.entitlement,
        proportional: p.proportional,
        adjustments,
        carriedIn: null,
        used: 0,
        usedFromCarry: 0,
        usedInAdvance: 0,
        expired: 0,
        expiring: 0,
        carriedOut: 0,
        carryoverProjected: false,
        autoCarryoverSuppressed: suppressed,
        balance: 0,
        windowStart,
        windowEnd,
        expiresOn,
        status: "open",
      },
    };
  });

  const applyExpiry = (i: number) => {
    const s = states[i];
    if (s.expiryApplied || s.expiryDay === null) return;
    s.expiryApplied = true;
    const leftOwn = Math.max(0, round(s.own - s.out.used));
    const leftCarry = Math.max(0, round(s.carry - s.out.usedFromCarry));
    const next = states[i + 1];
    let carried = 0;
    if (next && !next.out.autoCarryoverSuppressed) {
      carried = Math.min(leftOwn, carryoverCap(s.input.carryoverMaxRatio, s.input.entitlement));
      if (carried > 0) {
        next.carry = round(next.carry + carried);
        next.carryUnit = s.input.unit;
        next.carryWeekdays = s.input.weekdays;
        next.out.carriedIn = { days: next.carry, unit: s.input.unit };
      }
    }
    const lost = round(leftOwn - carried + leftCarry);
    const past = s.expiryDay < today;
    s.out.carriedOut = carried;
    s.out.carryoverProjected = !past;
    if (past) s.out.expired = lost;
    else s.out.expiring = lost;
  };

  const applyExpiriesBefore = (day: number) => {
    for (let i = 0; i < states.length; i++) {
      const e = states[i].expiryDay;
      if (e !== null && e < day) applyExpiry(i);
    }
  };

  const imputations: LedgerImputation[] = [];
  const impKey = new Map<string, LedgerImputation>();
  const record = (absenceId: string, s: State, days: number, fromCarry: boolean) => {
    const key = `${absenceId}|${s.input.year}|${fromCarry}`;
    const prev = impKey.get(key);
    if (prev) prev.days = round(prev.days + days);
    else {
      const imp: LedgerImputation = {
        absenceId,
        year: s.input.year,
        days,
        unit: fromCarry ? s.carryUnit : s.input.unit,
        fromCarry,
      };
      impKey.set(key, imp);
      imputations.push(imp);
    }
  };

  let unassigned = 0;
  const firstDay = dayNumber(`${input.ledgerStart}-01-01`);
  const absences = input.absences
    .filter((a) => a.id !== input.excludeAbsenceId)
    .slice()
    .sort((a, b) =>
      a.startOn === b.startOn ? a.id.localeCompare(b.id) : a.startOn < b.startOn ? -1 : 1,
    );

  for (const a of absences) {
    const start = dayNumber(a.startOn);
    const end = dayNumber(a.endOn);
    for (let d = Math.max(start, firstDay); d <= end; d++) {
      let value = 1;
      if (d === start && (a.halfDay === "start" || a.halfDay === "both")) value -= 0.5;
      if (d === end && (a.halfDay === "end" || a.halfDay === "both")) value -= 0.5;
      if (value <= 0) continue;
      applyExpiriesBefore(d);
      const available = states.filter(
        (s) => s.start <= d && !(s.expiryApplied && s.expiryDay !== null && s.expiryDay < d),
      );
      if (available.length === 0) {
        unassigned = round(unassigned + value);
        continue;
      }
      let remaining = value;
      let counted = false;
      for (const s of available) {
        if (remaining <= 0) break;
        // Carry-over first, in its origin unit.
        const carryLeft = round(s.carry - s.out.usedFromCarry);
        if (carryLeft > 0) {
          if (!input.counts(d, s.carryUnit, s.carryWeekdays)) {
            counted = true;
            remaining = 0;
            break;
          }
          const take = Math.min(carryLeft, remaining);
          s.out.usedFromCarry = round(s.out.usedFromCarry + take);
          record(a.id, s, take, true);
          remaining = round(remaining - take);
          counted = true;
          // The rest of the day goes to this period's own pool before a newer one (decision 14).
          if (remaining <= 0) break;
        }
        const ownLeft = round(s.own - s.out.used);
        if (ownLeft > 0) {
          if (!input.counts(d, s.input.unit, s.input.weekdays)) {
            counted = true;
            remaining = 0;
            break;
          }
          const take = Math.min(ownLeft, remaining);
          s.out.used = round(s.out.used + take);
          if (d < s.windowStartDay) s.out.usedInAdvance = round(s.out.usedInAdvance + take);
          record(a.id, s, take, false);
          remaining = round(remaining - take);
          counted = true;
        }
      }
      if (remaining > 0) {
        const s = available[available.length - 1];
        if (!counted && !input.counts(d, s.input.unit, s.input.weekdays)) continue;
        s.out.used = round(s.out.used + remaining);
        if (d < s.windowStartDay) s.out.usedInAdvance = round(s.out.usedInAdvance + remaining);
        record(a.id, s, remaining, false);
      }
    }
  }

  applyExpiriesBefore(today);

  for (const s of states) {
    const past = s.expiryApplied && s.expiryDay !== null && s.expiryDay < today;
    s.out.status = today < s.start ? "upcoming" : past ? "expired" : "open";
    s.out.balance = round(
      s.own +
        s.carry -
        s.out.used -
        s.out.usedFromCarry -
        (past ? s.out.expired + s.out.carriedOut : 0),
    );
  }

  return { periods: states.map((s) => s.out), imputations, unassigned };
}
