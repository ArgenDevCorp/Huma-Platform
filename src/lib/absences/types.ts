/**
 * Absences DTOs (B13 part D) shared by the server functions and the client hooks. Seeded type
 * keys are the database values; their labels come from i18n (`absences.typeKeys.<key>`).
 */
import type { HalfDay, VacationBalance } from "./vacation-balance";

export type { HalfDay };

export const HALF_DAYS = ["none", "start", "end", "both"] as const satisfies readonly HalfDay[];
export const SEEDED_TYPE_KEYS = [
  "vacation",
  "sick",
  "study",
  "parental",
  "moving",
  "other",
] as const;

export type AbsenceType = {
  id: string;
  /** English key of a seeded type (label by i18n) or null for a custom type. */
  key: string | null;
  name: string;
  color: string;
  paid: boolean;
  countsAgainstBalance: boolean;
  requiresProof: boolean;
  sortOrder: number;
  archived: boolean;
};

/** One absence as the module (absences:view) sees it. */
export type Absence = {
  id: string;
  employeeId: string;
  employeeName: string;
  departmentId: string | null;
  departmentName: string | null;
  typeId: string;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  notes: string | null;
  /** The proof is a record file: only records:view can download it. */
  proofFileId: string | null;
  version: number;
  cancelled: boolean;
  createdAt: string;
};

/**
 * Minimal-visibility absence (Calendar and Inicio): `type` is null when the caller has no
 * absences:view, and the UI shows a generic "Absent" (decision 22). Never notes nor proofs.
 */
export type AbsenceSlot = {
  id: string;
  employeeId: string;
  employeeName: string;
  departmentId: string;
  departmentName: string;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  type: { id: string; key: string | null; name: string; color: string } | null;
};

export type BalanceAdjustment = {
  id: string;
  employeeId: string;
  year: number;
  days: number;
  reason: string;
  createdAt: string;
};

export type EmployeeVacationBalance = VacationBalance & {
  employeeId: string;
  employeeName: string;
  departmentName: string;
  hireDate: string;
};

export const ABSENT_PERIODS = ["today", "week", "next_week"] as const;
export type AbsentPeriod = (typeof ABSENT_PERIODS)[number];

export type AbsentPanel = {
  period: AbsentPeriod;
  from: string;
  to: string;
  /** Whether the caller sees the types (absences:view). */
  typed: boolean;
  items: AbsenceSlot[];
};
