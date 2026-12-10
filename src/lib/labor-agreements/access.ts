import type { ModuleAccess } from "@/lib/people/types";

/** What the caller may do with labor agreements (UI gating only; the server checks again). Pure. */
export function agreementAccess(a: ModuleAccess) {
  return {
    canView: a.absences !== "none" || a.payroll !== "none" || a.records !== "none",
    canEdit: a.absences === "edit",
    canAssign: a.absences === "edit" || a.records === "edit" || a.payroll === "edit",
  };
}
