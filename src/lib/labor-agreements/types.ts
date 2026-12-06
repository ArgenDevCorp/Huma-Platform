/**
 * Labor agreements (convenios) and vacation policies (docs/plan/B17-feriados-convenios.md,
 * decisions 11 to 27). Pure types shared by the engines, the server and the UI.
 */

export type DayUnit = "calendar" | "business";

export type LaborAgreementKind = "law" | "cct" | "company";
export type LaborAgreementScope = "organization" | "location" | "department";
export type VacationStartRule = "any" | "monday";

export type VacationTier = { minYears: number; days: number; unit: DayUnit };

/** Rule columns of `labor_agreements` (decision 12), camelCase. */
export type AgreementRules = {
  tiers: VacationTier[];
  /** 'MM-DD' (art. 150: December 31). */
  seniorityCutoff: string;
  /** Art. 153: 1 day per N worked when art. 151 applies; null = no proportional. */
  proportionalDivisor: number | null;
  startRule: VacationStartRule;
  noticeDays: number;
  windowStart: string;
  windowEnd: string;
  minFractionDays: number;
  expires: boolean;
  expiryMonthDay: string;
  carryoverMaxRatio: number;
  /** ISO weekdays 1..7. */
  businessWeekdays: number[];
  /** null = what the company decides (`observe_non_working`). */
  nonWorkingDaysOff: boolean | null;
};

export type LaborAgreement = {
  id: string;
  kind: LaborAgreementKind;
  name: string;
  code: string | null;
  templateKey: string | null;
  countryCode: string;
  rules: AgreementRules;
  notes: string | null;
  version: number;
  archivedAt: string | null;
};

export type AgreementAssignment = {
  id: string;
  employeeId: string;
  /** null = back to the default. */
  agreementId: string | null;
  effectiveFrom: string;
  category: string | null;
};

export type AgreementDefault = {
  scope: LaborAgreementScope;
  locationId: string | null;
  departmentId: string | null;
  agreementId: string;
};

export type AgreementOrigin = "employee" | "department" | "location" | "organization" | "fallback";

export type AdjustmentKind = "correction" | "carryover" | "opening";
