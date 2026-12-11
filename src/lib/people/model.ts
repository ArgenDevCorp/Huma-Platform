/**
 * Pure people model on top of roster rows (design 1.6 and 3.2). Same return shape as the
 * legacy `payrollModel(state, today)`, keyed by employee uuid.
 */
import type { Employee } from "@/lib/sample-data";
import {
  EMPLOYEE_GENDER_LABEL,
  EXIT_TYPE_LABEL,
  LIFECYCLE_LABEL,
  MODALITY_LABEL,
  formatFileNumber,
  type LifecycleLabel,
} from "./mapping";
import type { EmployeeStage, Lifecycle, RosterRow } from "./types";
import { addMonths } from "@/lib/iso-date";

export type PayrollPerson = Employee & {
  /** "LG-0001" */
  fileNumber: string;
  stage: EmployeeStage;
  departmentId: string;
  /** Work location (null = none); the calendar filters people events by it. */
  locationId: string | null;
  managerId: string | null;
  personalEmail: string;
  exitDate: string;
  reason: string;
  exitType: string;
  rehireable: boolean | null;
  lifecycle: LifecycleLabel;
  /** PL-04: see RosterRow.hireCancelled (readable without exit-detail access). */
  hireCancelled: boolean;
};

/** Accepts DD/MM/YYYY (old demo data) and returns ISO; ISO passes through. */
export function isoDate(value: string) {
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value.split("/").reverse().join("-");
  return value;
}

/** Rule 1.6, identical to the `lifecycle` column of `public.employee_roster`. */
export function deriveLifecycle(
  row: Pick<RosterRow, "exitDate" | "hireDate" | "stage">,
  today: string,
): Lifecycle {
  // PL-04: a cancelled hire is exited at once, although its exit date is the future hire date.
  if (row.exitDate) return row.stage === "exited" || row.exitDate <= today ? "exited" : "leaving";
  if (row.hireDate > today && row.stage !== "active") return "upcoming";
  return "active";
}

export function toPayrollPerson(row: RosterRow, today: string): PayrollPerson {
  const lifecycle = LIFECYCLE_LABEL[deriveLifecycle(row, today)];
  return {
    id: row.id,
    name: row.fullName,
    role: row.position ?? "—",
    dept: row.departmentName,
    country: row.country ?? "—",
    office: row.city || "—",
    status: lifecycle === "Baja" ? "Baja" : row.stage === "onboarding" ? "Onboarding" : "Activo",
    joined: row.hireDate,
    birthday: row.birthDate ?? "",
    modality: MODALITY_LABEL[row.modality],
    lead: row.managerName ?? "—",
    email: row.workEmail ?? "",
    gender: row.gender ? EMPLOYEE_GENDER_LABEL[row.gender] : undefined,
    fileNumber: formatFileNumber(row.fileNumber),
    stage: row.stage,
    departmentId: row.departmentId,
    locationId: row.locationId ?? null,
    managerId: row.managerId,
    personalEmail: row.personalEmail ?? "",
    exitDate: row.exitDate ?? "",
    reason: row.exitReason ?? "",
    // A cancelled hire is not an exit detail, so it is labelled even when exitType is redacted.
    exitType: row.hireCancelled
      ? EXIT_TYPE_LABEL.hire_cancelled
      : row.exitType
        ? EXIT_TYPE_LABEL[row.exitType]
        : "—",
    rehireable: row.rehireEligible,
    lifecycle,
    hireCancelled: row.hireCancelled,
  };
}

/**
 * In the Onboarding screen's list (design rule 1.6): stage onboarding or upcoming hire. PL-02:
 * stage upcoming_hire stays listed after its hire date ("Ingreso sin onboarding iniciado"),
 * since nothing moves it to active on its own.
 */
export const inOnboardingList = (p: Pick<PayrollPerson, "stage" | "lifecycle">) =>
  p.stage === "onboarding" || p.stage === "upcoming_hire" || p.lifecycle === "Próximo ingreso";

/** PL-02: the hire date arrived but nobody started the onboarding. */
export const onboardingNotStarted = (
  p: Pick<PayrollPerson, "stage" | "joined">,
  today: string,
): boolean => p.stage === "upcoming_hire" && p.joined <= today;

/**
 * PL-04: a hire that was cancelled before it happened (kept for audit, never counted). Keyed on
 * the roster flag, not on exitType, which is null for viewers without exit details.
 */
export const isCancelledHire = (p: Pick<PayrollPerson, "hireCancelled">) => p.hireCancelled;

/** In the Offboarding screen's list (rule 1.6): an exit date, and leaving or stage offboarding. */
export const inOffboardingList = (
  p: Pick<PayrollPerson, "stage" | "lifecycle"> & { exitDate?: string | null },
) => Boolean(p.exitDate) && (p.lifecycle === "En proceso de baja" || p.stage === "offboarding");

/**
 * Who the Onboarding/Offboarding screen shows. A pick from the selector wins; otherwise the
 * `?person=` link (an id, or a name in old links), else the first in the list. A link to someone
 * not in the list selects nobody (`missing`), instead of silently showing someone else.
 */
export function resolveListTarget<T extends { id: string; name: string }>(
  list: readonly T[],
  selected: string,
  target: string | undefined,
): { current: T | undefined; missing: boolean } {
  if (selected) {
    return { current: list.find((p) => p.id === selected) ?? list[0], missing: false };
  }
  if (target) {
    const hit = list.find((p) => p.id === target) ?? list.find((p) => p.name === target);
    return hit ? { current: hit, missing: false } : { current: undefined, missing: true };
  }
  return { current: list[0], missing: false };
}

/** Were they on the payroll on that date? (already joined and not yet gone) */
export const activeOn = (p: PayrollPerson, date: string) =>
  p.lifecycle !== "Próximo ingreso" && p.joined <= date && (!p.exitDate || p.exitDate > date);

/**
 * Headcount change versus the same day of the previous month and of the previous year (day
 * clamped to the month end: Mar 31 → Feb 28, Feb 29 → Feb 28). `year` is null when nobody in the
 * roster had joined by then (no data a year back: a +N there would only mean "we started using
 * HUMA"). Cancelled hires are never active (their exit date is their hire date).
 */
export function headcountChange(
  people: readonly PayrollPerson[],
  today: string,
  /** The "Actuales" count, so the KPIs agree with each other. */
  activeNow: number,
): { month: number; year: number | null } {
  const monthAgo = addMonths(today, -1);
  const yearAgo = addMonths(today, -12);
  const count = (date: string) => people.filter((p) => activeOn(p, date)).length;
  const hasYearData = people.some(
    (p) => p.lifecycle !== "Próximo ingreso" && !isCancelledHire(p) && p.joined <= yearAgo,
  );
  return {
    month: activeNow - count(monthAgo),
    year: hasYearData ? activeNow - count(yearAgo) : null,
  };
}

export function buildPayrollModel(rows: readonly RosterRow[], today: string) {
  const all = rows.map((r) => toPayrollPerson(r, today));
  const active = all.filter(
    (p) => p.lifecycle === "Activo" || p.lifecycle === "En proceso de baja",
  );
  const upcoming = all.filter((p) => p.lifecycle === "Próximo ingreso" && p.stage !== "onboarding");
  const leaving = all.filter((p) => p.exitDate);
  const historical = all.filter((p) => p.lifecycle !== "Próximo ingreso" && !isCancelledHire(p));
  const change = headcountChange(all, today, active.length);
  return {
    all,
    active,
    upcoming,
    leaving,
    historical,
    counts: {
      active: active.length,
      exits: leaving.filter((p) => p.lifecycle === "Baja" && !isCancelledHire(p)).length,
      historical: historical.length,
      /** Versus the same day of the previous month. */
      delta: change.month,
      /** Versus the same day of the previous year; null without data that far back. */
      deltaYear: change.year,
    },
  };
}

export type PayrollModel = ReturnType<typeof buildPayrollModel>;
