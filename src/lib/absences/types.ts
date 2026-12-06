/**
 * Absences DTOs (B13 part D) shared by the server functions and the client hooks. Seeded type
 * keys are the database values; their labels come from i18n (`absences.typeKeys.<key>`).
 */
import type { LedgerPeriod } from "../labor-agreements/ledger";
import type { AdjustmentKind, DayUnit } from "../labor-agreements/types";
import type { ContractType } from "../people/types";
import type { HalfDay } from "./vacation-balance";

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
  /** Art. 152 (B17 decision 16): false for unjustified absences or suspensions. */
  countsAsWorked: boolean;
  sortOrder: number;
  archived: boolean;
  /** B14 part B: how the portal may use the type, notice in days and minimum per request. */
  selfService: "hr_only" | "request" | "notice";
  minNoticeDays: number;
  minRequestDays: number;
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
  /** B14 part B: the absence came from an employee request. */
  requestId: string | null;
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
  kind: AdjustmentKind;
  createdAt: string;
};

/** One ledger period of a person (B17 T7) with its agreement. */
export type BalancePeriod = LedgerPeriod & {
  agreementName: string | null;
  agreementNeedsReview: boolean;
  seniorityYears: number;
  /** Business-day period with a year without holiday catalog (decision 2). */
  holidaysMissing: boolean;
};

export type EmployeeVacationBalance = {
  employeeId: string;
  employeeName: string;
  departmentName: string;
  hireDate: string;
  contractType: ContractType | null;
  /** contractor / internship: the LCT may not apply (decision 27). */
  contractWarning: boolean;
  /** The requested period, or null when the person has no period that year. */
  period: BalancePeriod | null;
  /** Every period of the ledger (ledger_start_year to year + 1). */
  periods: BalancePeriod[];
};

export type VacationBalancesPage = {
  year: number;
  ledgerStartYear: number;
  /** Periods the ledger walks (decision 19: suggest moving the start year when > 8). */
  ledgerSpan: number;
  balances: EmployeeVacationBalance[];
  adjustments: BalanceAdjustment[];
  total: number;
  page: number;
  pageSize: number;
};

export type AbsencePreview = {
  calendarDays: number;
  businessDays: number;
  /** Unit of the agreement on the start date (business days use its weekdays). */
  unit: DayUnit;
  holidays: { date: string; name: string; kind: "holiday" | "nonWorking" }[];
  warnings: string[];
  /** Null without absences:view (decision 20) or when the type does not count. */
  deducted: { year: number; days: number; unit: DayUnit }[] | null;
  balance: { year: number; before: number; after: number; unit: DayUnit } | null;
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
