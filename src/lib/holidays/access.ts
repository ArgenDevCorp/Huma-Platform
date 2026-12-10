import type { ModuleAccess } from "@/lib/people/types";

/** What the caller may do with holidays (UI gating only; the server checks again). Pure. */
export function holidayAccess(access: ModuleAccess) {
  return {
    canView: access.calendar !== "none" || access.absences !== "none",
    canEdit: access.calendar === "edit" || access.absences === "edit",
    canEditRegion: access.payroll === "edit" || access.absences === "edit",
    canEditLedgerStart: access.absences === "edit",
  };
}
