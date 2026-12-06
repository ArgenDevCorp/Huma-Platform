/**
 * The single permission map of the timeline (B19 decisions 11 and 17). The server computes the
 * visible sources with it; the UI only reads `response.sources`. If modules change (B22), this
 * file, private.can_view_job_history and private.can_view_compensation are the only places.
 */
import type { AppModule, ModuleAccess } from "@/lib/people/types";
import type { TimelineSource } from "./types";

type Role = "owner" | "admin" | "leader" | "member";

const RANK = { none: 0, view: 1, edit: 2 } as const;
function has(access: ModuleAccess, modules: readonly AppModule[], level: "view" | "edit") {
  return modules.some((m) => RANK[access[m]] >= RANK[level]);
}

/** Base guard of the timeline and the snapshot. */
export const TIMELINE_MODULES: readonly AppModule[] = ["records", "payroll"];
/** Salary: a sensitive datum requires the edit level (like employee_sensitive). */
export const COMPENSATION_MODULES: readonly AppModule[] = ["payroll"];

export function canViewTimeline(access: ModuleAccess) {
  return has(access, TIMELINE_MODULES, "view");
}

export function canViewCompensation(access: ModuleAccess) {
  return has(access, COMPENSATION_MODULES, "edit");
}

export function canEditJobHistory(access: ModuleAccess) {
  return has(access, TIMELINE_MODULES, "edit");
}

/** Labels of sensitive_updated: only records editors. */
export function canSeeSensitiveLabels(access: ModuleAccess) {
  return has(access, ["records"], "edit");
}

export const SOURCE_ACCESS: Record<TimelineSource, (a: ModuleAccess, role: Role) => boolean> = {
  lifecycle: () => true,
  // Exit type and reason (B22 decision 13): payroll, offboarding or analytics view.
  exit_details: (a) => has(a, ["payroll", "offboarding", "analytics"], "view"),
  job: () => true,
  preboarding: (a) => has(a, ["onboarding", "records"], "view"),
  compensation: (a) => canViewCompensation(a),
  absence: (a) => has(a, ["absences"], "view"),
  // B14 part B requests: never notes, decision comments or proofs (sanitized in the service).
  absence_request: (a) => has(a, ["absences"], "view"),
  // B15 payslip batches need payslips:view; RLS (documents_select) filters per row.
  document: (a) => has(a, ["documents", "payslips"], "view"),
  file: (a) => has(a, ["records"], "view"),
  generated: (a) => has(a, ["records"], "view"),
  survey: (a) => has(a, ["surveys"], "view"),
  leader_alert: (_a, role) => role === "owner" || role === "admin",
  labor_agreement: () => true,
  // B20: identified pulses, status only (never answers nor the attention signal).
  onboarding_pulse: (a) => has(a, ["onboarding"], "view"),
  // B20: server-stamped doneOn of the onboarding checklist steps (RLS onboarding:view).
  onboarding_step: (a) => has(a, ["onboarding"], "view"),
  milestone: () => true,
};

export function visibleSources(access: ModuleAccess, role: Role): TimelineSource[] {
  return (Object.keys(SOURCE_ACCESS) as TimelineSource[]).filter((s) =>
    SOURCE_ACCESS[s](access, role),
  );
}
