import type { ModuleAccess } from "@/lib/people/types";

/** What the caller may do with labor agreements (UI gating only; the server checks again). Pure. */
export function agreementAccess(a: ModuleAccess) {
  return {
    canView: a.absences !== "none" || a.payroll !== "none" || a.records !== "none",
    canEdit: a.absences === "edit",
    canAssign: a.absences === "edit" || a.records === "edit" || a.payroll === "edit",
  };
}

/**
 * Buttons of one agreement in Ajustes → Calendario laboral → Convenios. Rules and union days open
 * for anyone who sees agreements (the server lets readers load them), labelled "Editar" only with
 * the edit right (`absences:edit`, what `upsert_labor_agreement` and `save_agreement_days` need);
 * readers get "Ver". Pure.
 */
export function agreementRowActions(a: ModuleAccess, archived: boolean) {
  const access = agreementAccess(a);
  const mode = access.canEdit ? ("edit" as const) : ("view" as const);
  return {
    rules: mode,
    days: mode,
    assign: access.canAssign && !archived,
    archive: access.canEdit,
  };
}
