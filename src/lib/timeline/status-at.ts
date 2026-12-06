/**
 * Employment status on a date (B19 decision 23). Extends the "active on D" rule of
 * analytics_people with past exits of rehired people (reactivated events).
 */
import type { EmploymentStatus } from "./types";

export type ReactivationSpan = { exitDate: string; reactivatedOn: string };

export function statusAt(
  on: string,
  employee: { hireDate: string; exitDate: string | null },
  reactivations: readonly ReactivationSpan[] = [],
): EmploymentStatus {
  if (on < employee.hireDate) return "not_hired";
  if (reactivations.some((r) => r.exitDate <= on && on < r.reactivatedOn)) return "exited";
  if (employee.exitDate && on >= employee.exitDate) return "exited";
  return "employed";
}

/** Calendar days between two YYYY-MM-DD dates (UTC, no timezone drift). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Seniority on D = D - hire_date (rehire gaps not discounted; see the card note). */
export function seniorityDays(on: string, hireDate: string): number {
  return Math.max(0, daysBetween(hireDate, on));
}
