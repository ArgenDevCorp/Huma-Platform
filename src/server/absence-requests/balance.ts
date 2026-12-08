/**
 * Vacation balance of one person from `vacation_balance_inputs` / `absence_action_balance_inputs`
 * (B14 decision 12). The RPC returns the rows B17's ledger needs (agreements without notes,
 * defaults, assignments, days off already resolved, catalog years, absences, adjustments and
 * pending requests), so the portal and the public page run the same `personLedger` as HR
 * without reading any table.
 */
import { countDays, dayNumber, type DaySet } from "@/lib/holidays/day-set";
import type { HalfDay } from "@/lib/absences/vacation-balance";
import {
  periodRule,
  personLedger,
  previewAgainstLedger,
  type NonWorkedByYear,
  type PersonAbsence,
  type PersonInput,
} from "@/lib/absences/period-balance";
import { availableWithPending, requestWarnings } from "@/lib/absences/vacation-rules";
import type { RequestBalance, RequestPreview } from "@/lib/absence-requests/types";
import type { LedgerAdjustment } from "@/lib/labor-agreements/ledger";
import type { VacationWarning } from "@/lib/labor-agreements/rules";
import { resolveAgreement } from "@/lib/labor-agreements/resolve";
import { LCT_RULES } from "@/lib/labor-agreements/templates";
import type {
  AdjustmentKind,
  AgreementAssignment,
  AgreementDefault,
  DayUnit,
  LaborAgreement,
  LaborAgreementScope,
} from "@/lib/labor-agreements/types";
import { toAgreement } from "../time-off/context";

type Raw = Record<string, unknown>;
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);
const s = (v: unknown) => (v === null || v === undefined ? null : String(v));
const half = (v: unknown): HalfDay => (v === "start" || v === "end" || v === "both" ? v : "none");
const round2 = (n: number) => Math.round(n * 100) / 100;

type Pending = { id: string; startOn: string; endOn: string; halfDay: HalfDay };

export type BalanceInputs = {
  employeeId: string;
  person: PersonInput;
  absences: PersonAbsence[];
  adjustments: LedgerAdjustment[];
  pending: Pending[];
  ledgerStart: number;
  daysOff: DaySet;
  /** Not-worked days per year and ISO weekday (art. 151), without the dated rows. */
  nonWorkedByYear?: NonWorkedByYear;
};

function parseNonWorked(v: unknown): NonWorkedByYear | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = new Map<number, number[]>();
  for (const row of v as Raw[]) {
    const year = Number(row.year);
    const weekday = Number(row.weekday);
    const days = Number(row.days);
    if (!Number.isInteger(year) || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
      continue;
    }
    if (!Number.isFinite(days)) continue;
    const arr = out.get(year) ?? [0, 0, 0, 0, 0, 0, 0, 0];
    arr[weekday] = round2(arr[weekday] + days);
    out.set(year, arr);
  }
  return out;
}

export function parseBalanceInputs(raw: unknown): BalanceInputs | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  if (typeof r.hireDate !== "string") return null;
  const employeeId = String(r.employeeId ?? "");
  const agreements = new Map<string, LaborAgreement>();
  for (const a of arr(r.agreements)) {
    const ag = toAgreement(a);
    agreements.set(ag.id, ag);
  }
  const defaults: AgreementDefault[] = arr(r.defaults).map((d) => ({
    scope: String(d.scope) as LaborAgreementScope,
    locationId: s(d.location_id),
    departmentId: s(d.department_id),
    agreementId: String(d.agreement_id),
  }));
  const assignments: AgreementAssignment[] = arr(r.assignments).map((a) => ({
    id: String(a.id),
    employeeId: String(a.employee_id),
    agreementId: s(a.agreement_id),
    effectiveFrom: String(a.effective_from),
    category: null,
  }));
  const daysOff = new Set<number>(arr(r.daysOff).map((d) => dayNumber(String(d.date))));
  const catalogYears = new Set<number>(
    (Array.isArray(r.catalogYears) ? (r.catalogYears as unknown[]) : []).map(Number),
  );
  const employee = { id: employeeId, departmentId: s(r.departmentId), locationId: s(r.locationId) };
  const person: PersonInput = {
    hireDate: r.hireDate,
    exitDate: s(r.exitDate),
    agreementOn: (on) =>
      resolveAgreement({ employee, on, assignments, defaults, agreements }).agreement,
    daysOff,
    missingCatalog: (from, to) => {
      const out: number[] = [];
      for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
        if (!catalogYears.has(y)) out.push(y);
      }
      return out;
    },
  };
  return {
    employeeId,
    person,
    daysOff,
    ledgerStart: Number(r.ledgerStartYear ?? 2026),
    nonWorkedByYear: parseNonWorked(r.nonWorked),
    absences: arr(r.absences).map((a) => ({
      id: String(a.id),
      startOn: String(a.startOn),
      endOn: String(a.endOn),
      halfDay: half(a.halfDay),
      countsAgainstBalance: a.countsAgainstBalance === true,
      countsAsWorked: a.countsAsWorked !== false,
    })),
    adjustments: arr(r.adjustments).map((a) => ({
      year: Number(a.year),
      days: Number(a.days),
      kind: String(a.kind ?? "manual") as AdjustmentKind,
    })),
    pending: arr(r.pending).map((p) => ({
      id: String(p.id),
      startOn: String(p.startOn),
      endOn: String(p.endOn),
      halfDay: half(p.halfDay),
    })),
  };
}

const asAbsence = (p: Pending): PersonAbsence => ({
  ...p,
  id: `pending:${p.id}`,
  countsAgainstBalance: true,
  countsAsWorked: true,
});

function ledgerFor(
  inp: BalanceInputs,
  toYear: number,
  today: string,
  extra: readonly PersonAbsence[] = [],
) {
  return personLedger({
    person: inp.person,
    absences: [...inp.absences, ...extra],
    adjustments: inp.adjustments,
    ledgerStart: inp.ledgerStart,
    toYear,
    today,
    nonWorkedByYear: inp.nonWorkedByYear,
  });
}

/** Balance of `year`: entitlement, used, pending (requests) and available (decision 12). */
export function requestBalance(
  inp: BalanceInputs,
  year: number,
  today: string,
  excludeRequestId: string | null = null,
): RequestBalance | null {
  if (year < inp.ledgerStart) return null;
  const toYear = Math.max(year + 1, inp.ledgerStart);
  const base = ledgerFor(inp, toYear, today);
  const period = base.periods.find((p) => p.year === year);
  if (!period) return null;
  const pending = inp.pending.filter((p) => p.id !== excludeRequestId);
  const withPending = ledgerFor(inp, toYear, today, pending.map(asAbsence));
  const total = (l: typeof base) => l.periods.reduce((acc, p) => acc + p.balance, 0);
  const pendingDays = round2(Math.max(0, total(base) - total(withPending)));
  const balance = round2(period.balance);
  return {
    year,
    unit: period.unit,
    entitlement: period.entitlement,
    used: round2(period.used + period.usedFromCarry),
    carriedIn: period.carriedIn?.days ?? 0,
    balance,
    pending: pendingDays,
    available: availableWithPending(balance, pendingDays),
  };
}

/** Days, balance after and warnings of a request (portal dialog, approver panel, public page). */
export function previewRequest(input: {
  inputs: BalanceInputs;
  today: string;
  request: { startOn: string; endOn: string; halfDay: HalfDay };
  countsAgainstBalance: boolean;
  minRequestDays: number;
  vacationWarningsOn: boolean;
  excludeRequestId?: string | null;
}): RequestPreview {
  const { inputs, request } = input;
  const exclude = input.excludeRequestId ?? null;
  const agreement = inputs.person.agreementOn(request.startOn);
  const rules = agreement?.rules ?? LCT_RULES;
  const year = Number(request.startOn.slice(0, 4));
  // Days of the request in the unit of its start year's period, the same rule as
  // private.absence_request_days (the server's min_request_days check).
  const period = periodRule(inputs.person, year);
  const unit: DayUnit = period.unit;
  const days = countDays(request, unit, inputs.daysOff, period.rules.businessWeekdays);
  const warnings: VacationWarning[] =
    input.countsAgainstBalance && input.vacationWarningsOn
      ? requestWarnings({
          rules,
          request,
          today: input.today,
          daysOff: inputs.daysOff,
          minRequestDays: input.minRequestDays,
        })
      : [];
  if (!input.countsAgainstBalance) {
    return {
      days,
      balanceDays: days,
      unit,
      warnings,
      balance: null,
      availableAfter: null,
      exceeds: false,
    };
  }
  const balance = requestBalance(inputs, year, input.today, exclude);
  const p = previewAgainstLedger({
    person: inputs.person,
    absences: [
      ...inputs.absences,
      ...inputs.pending.filter((x) => x.id !== exclude).map(asAbsence),
    ],
    adjustments: inputs.adjustments,
    ledgerStart: inputs.ledgerStart,
    today: input.today,
    request,
    excludeAbsenceId: null,
    nonWorkedByYear: inputs.nonWorkedByYear,
  });
  const taken = round2(p.imputations.reduce((acc, i) => acc + i.days, 0));
  if (p.advance) warnings.push("advance");
  const availableAfter = balance ? round2(balance.available - taken) : null;
  const exceeds = p.exceeds || (availableAfter !== null && availableAfter < 0);
  if (exceeds) warnings.push("exceeds_balance");
  return { days, balanceDays: taken || days, unit, warnings, balance, availableAfter, exceeds };
}
