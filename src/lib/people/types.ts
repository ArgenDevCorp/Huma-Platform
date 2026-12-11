import type { OnbPhase } from "@/lib/sample-data";

/**
 * People DTOs shared by the server functions and the client hooks. Enum values are the
 * English database values; Spanish only appears after `./mapping`.
 */

/** JSON-serializable value (server function payloads must be serializable). */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export const EMPLOYEE_STAGES = [
  "upcoming_hire",
  "onboarding",
  "active",
  "offboarding",
  "exited",
] as const;
export type EmployeeStage = (typeof EMPLOYEE_STAGES)[number];

export const WORK_MODALITIES = ["on_site", "hybrid", "remote"] as const;
export type WorkModality = (typeof WORK_MODALITIES)[number];

export const CONTRACT_TYPES = [
  "employee",
  "contractor",
  "fixed_term",
  "internship",
  "other",
] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const WORK_SCHEDULES = ["full_time", "part_time"] as const;
export type WorkSchedule = (typeof WORK_SCHEDULES)[number];

export const GENDERS = ["female", "male", "non_binary", "prefer_not_to_say", "other"] as const;
export type Gender = (typeof GENDERS)[number];

export const DOCUMENT_TYPES = ["dni", "passport", "other"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Every stored exit type; `hire_cancelled` marks a hire that never happened (PL-04). */
export const EXIT_TYPES = ["resignation", "termination", "hire_cancelled"] as const;
export type ExitType = (typeof EXIT_TYPES)[number];
/** Exit types an offboarding may choose (a cancelled hire has its own action). */
export const OFFBOARDING_EXIT_TYPES = ["resignation", "termination"] as const;

export const EXIT_STATUSES = ["in_progress", "completed", "cancelled"] as const;
export type ExitStatus = (typeof EXIT_STATUSES)[number];

export const CHECKLIST_KINDS = ["onboarding", "offboarding"] as const;
export type ChecklistKind = (typeof CHECKLIST_KINDS)[number];

export const LANGUAGE_CODES = ["es", "en", "pt", "fr", "de", "it"] as const;
export type LanguageCode = (typeof LANGUAGE_CODES)[number];

export const EMERGENCY_RELATIONS = [
  "mother",
  "father",
  "partner",
  "sibling",
  "child",
  "friend",
  "other",
] as const;
export type EmergencyRelation = (typeof EMERGENCY_RELATIONS)[number];

export type LifecycleEventType =
  | "hired"
  | "onboarding_started"
  | "onboarding_completed"
  | "offboarding_started"
  | "exit_cancelled"
  | "exit_completed"
  | "reactivated"
  | "position_changed"
  | "department_changed"
  | "location_changed"
  | "manager_changed"
  | "buddy_changed"
  | "hire_cancelled"
  | "hire_reopened"
  | "profile_updated"
  | "sensitive_updated";

/** Derived lifecycle (rule 1.6), never stored. */
export const LIFECYCLES = ["upcoming", "active", "leaving", "exited"] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

export const APP_MODULES = [
  "home",
  "onboarding",
  "payroll",
  "records",
  "documents",
  "payslips",
  "offboarding",
  "calendar",
  "analytics",
  "surveys",
  "templates",
  "absences",
  "recruiting",
  "admin",
  "settings",
] as const;
export type AppModule = (typeof APP_MODULES)[number];
export type AccessLevel = "none" | "view" | "edit";
export type ModuleAccess = Record<AppModule, AccessLevel>;

/** One row of `public.employee_roster`, camelCased. No lifecycle: the client derives it. */
export type RosterRow = {
  id: string;
  fileNumber: number;
  externalRef: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  workEmail: string | null;
  position: string | null;
  departmentId: string;
  departmentName: string;
  locationId: string | null;
  country: string | null;
  city: string | null;
  managerId: string | null;
  managerName: string | null;
  modality: WorkModality;
  contractType: ContractType | null;
  workSchedule: WorkSchedule | null;
  gender: Gender | null;
  genderOther: string | null;
  birthDate: string | null;
  hireDate: string;
  exitDate: string | null;
  stage: EmployeeStage;
  personalEmail: string | null;
  exitType: ExitType | null;
  exitReason: string | null;
  rehireEligible: boolean | null;
  exitStatus: ExitStatus | null;
  /**
   * PL-04: the hire was cancelled before it happened. Not an exit detail: every people viewer
   * reads it (exitType is null without exit-detail access), so counts and events use this.
   */
  hireCancelled: boolean;
};

export type EmergencyContact = { name: string; relation: EmergencyRelation; phone: string };

export type EmployeePersonal = {
  personalEmail: string | null;
  phone: string | null;
  nationality: string | null;
  residenceCountry: string | null;
  hasChildren: boolean;
  childrenCount: number | null;
  nativeLanguage: LanguageCode | null;
  secondaryLanguages: LanguageCode[];
  hasUniversity: boolean;
  career: string | null;
};

export type EmployeeSensitive = {
  documentType: DocumentType | null;
  documentNumber: string | null;
  cuil: string | null;
  taxId: string | null;
  bankName: string | null;
  bankAccount: string | null;
  bankAlias: string | null;
  emergencyContacts: EmergencyContact[];
};

export type LifecycleEvent = {
  id: number;
  eventType: LifecycleEventType;
  effectiveDate: string;
  fromStage: EmployeeStage | null;
  toStage: EmployeeStage | null;
  changes: { [key: string]: Json };
  actorUserId: string | null;
  createdAt: string;
};

export type EmployeeDetail = {
  employee: RosterRow;
  personal: EmployeePersonal | null;
  sensitive: EmployeeSensitive | null;
  canEditSensitive: boolean;
  /**
   * B10 encryption: true when the sensitive section could not be decrypted at all (no master
   * key in this environment). The record opens without that section.
   */
  sensitiveUnavailable?: boolean;
  /** Columns that could not be decrypted (shown empty). */
  sensitiveErrors?: string[];
};

/** B22 profile page: no sensitive data, no audit (decision 14). */
export type EmployeeOverview = {
  employee: RosterRow;
  personal: EmployeePersonal | null;
  canEditSensitive: boolean;
};

/** Wizard form minus file blobs. Sensitive keys are stripped for non records editors. */
export type DraftPayload = { [key: string]: Json };
export type DraftRow = { id: string; payload: DraftPayload; createdAt: string; updatedAt: string };

export type ChecklistState = {
  phases: OnbPhase[];
  hiddenStepIds: number[];
  hiddenPhaseIds: string[];
};
export type ChecklistRow = { employeeId: string; state: ChecklistState; version: number };

export type OrgCatalog = {
  departments: { id: string; name: string }[];
  locations: { id: string; country: string; city: string }[];
  positions: string[];
};

export type PayrollTab = "current" | "upcoming" | "exits" | "history";
export type PayrollSortKey =
  | "name"
  | "position"
  | "department"
  | "country"
  | "hireDate"
  | "exitDate"
  | "tenure"
  | "fileNumber"
  | "modality"
  | "birthday"
  | "lead"
  | "workEmail"
  | "personalEmail"
  | "exitType"
  | "reason"
  | "rehireable"
  | "lifecycle";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export const PEOPLE_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  invalid_transition: 409,
  stale_version: 409,
  duplicate_email: 409,
  duplicate_document: 409,
  absence_overlap: 409,
  buddy_inactive: 409,
  buddy_no_work_email: 409,
  // B20 decision 24: the leader cannot be the buddy.
  buddy_is_manager: 409,
  kit_files_limit: 409,
  holiday_exists: 409,
  agreement_in_use: 409,
  // B14 part A: employee portal invitations and links.
  employee_exited: 409,
  account_exists: 409,
  email_not_in_record: 409,
  too_many_sends: 409,
  email_quota_exceeded: 409,
  // B19: job history and compensation.
  affects_current: 409,
  effective_before_last_change: 409,
  compensation_duplicate_day: 409,
  // B14 part B: absence requests.
  request_overlap: 409,
  notice_too_short: 409,
  below_min_days: 409,
  over_balance: 409,
  self_approval: 409,
  portal_disabled: 403,
  too_many_pending: 409,
  rate_limited: 429,
  blackout_blocked: 409,
  delegation_overlap: 409,
  failed: 500,
  encryption_unavailable: 503,
} as const;
export type PeopleErrorCode = keyof typeof PEOPLE_ERROR_STATUS;

const AUTH_CODES: Record<string, PeopleErrorCode> = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
};

/**
 * Reads the error code of a rejected server function on the client. Server errors arrive
 * as `Error` whose message is the code (same convention as B1: `PeopleError`, `AuthError`).
 */
export function peopleErrorCode(error: unknown): PeopleErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in PEOPLE_ERROR_STATUS) return message as PeopleErrorCode;
  return AUTH_CODES[message] ?? "failed";
}

/** Errors that a retry cannot fix. */
export function isFinalPeopleError(error: unknown): boolean {
  const status = PEOPLE_ERROR_STATUS[peopleErrorCode(error)];
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 409;
}
