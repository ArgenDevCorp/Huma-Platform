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

// ---------------------------------------------------------------------------
// Server responses (B17 T6)
// ---------------------------------------------------------------------------
export type AgreementCounts = Record<AgreementOrigin, number>;

export type AgreementListItem = LaborAgreement & {
  /** People resolved to this agreement today, by origin. */
  counts: AgreementCounts;
  needsReview: boolean;
  sources: string[];
};

export type NamedRef = { id: string; name: string };

export type AgreementsOverview = {
  agreements: AgreementListItem[];
  defaults: AgreementDefault[];
  departments: NamedRef[];
  locations: NamedRef[];
  /** Active people (for the bulk assignment): id, name, department and location. */
  people: {
    id: string;
    name: string;
    departmentId: string | null;
    locationId: string | null;
    agreementId: string | null;
  }[];
  today: string;
};

export type AgreementTemplateSummary = {
  key: string;
  kind: LaborAgreementKind;
  name: string;
  code: string | null;
  needsReview: boolean;
  sources: string[];
  notes: string;
};

export type AgreementDayRow = { onDate: string; name: string; kind: "holiday" | "non_working" };

export type AgreementDays = {
  agreementId: string;
  year: number;
  days: AgreementDayRow[];
  /** True when nothing is saved for the year and `days` comes from the template. */
  proposed: boolean;
};

export type EmployeeRegime = {
  employeeId: string;
  today: string;
  agreement: { id: string; name: string; kind: LaborAgreementKind; needsReview: boolean } | null;
  origin: AgreementOrigin;
  /** Department or location name when the origin is a default. */
  originName: string | null;
  category: string | null;
  unit: DayUnit | null;
  seniorityYears: number;
  region: { countryCode: string; subdivisionCode: string | null; subdivisionName: string | null };
  history: {
    id: string;
    agreementId: string | null;
    agreementName: string | null;
    effectiveFrom: string;
    category: string | null;
  }[];
};

/** Earliest effective date of an agreement assignment (assign_labor_agreement rule; the latest is today + 366). */
export const ASSIGNMENT_MIN_DATE = "2000-01-01";
