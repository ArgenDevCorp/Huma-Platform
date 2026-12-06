/**
 * Agreement of an employee on a date (decision 13). TypeScript twin of
 * private.employee_agreement (parity cases R1-R6 in docs/B17-DESIGN.md §6).
 *
 * Precedence: the latest assignment with effectiveFrom <= on (unless it points back to the
 * default) → department default → location default → company default. Department and
 * location are today's (employees keep no history of them).
 */
import type {
  AgreementAssignment,
  AgreementDefault,
  AgreementOrigin,
  LaborAgreement,
} from "./types";

export type ResolvedAgreement = {
  agreement: LaborAgreement | null;
  origin: AgreementOrigin;
  /** The assignment in force (also when it points back to the default). */
  assignment: AgreementAssignment | null;
};

export function assignmentOn(
  assignments: readonly AgreementAssignment[],
  employeeId: string,
  on: string,
): AgreementAssignment | null {
  let best: AgreementAssignment | null = null;
  for (const a of assignments) {
    if (a.employeeId !== employeeId || a.effectiveFrom > on) continue;
    if (!best || a.effectiveFrom > best.effectiveFrom) best = a;
  }
  return best;
}

export function defaultAgreementId(
  employee: { departmentId: string | null; locationId: string | null },
  defaults: readonly AgreementDefault[],
): { agreementId: string; origin: AgreementOrigin } | null {
  const dep = defaults.find(
    (d) =>
      d.scope === "department" && employee.departmentId && d.departmentId === employee.departmentId,
  );
  if (dep) return { agreementId: dep.agreementId, origin: "department" };
  const loc = defaults.find(
    (d) => d.scope === "location" && employee.locationId && d.locationId === employee.locationId,
  );
  if (loc) return { agreementId: loc.agreementId, origin: "location" };
  const org = defaults.find((d) => d.scope === "organization");
  if (org) return { agreementId: org.agreementId, origin: "organization" };
  return null;
}

export function resolveAgreement(input: {
  employee: { id: string; departmentId: string | null; locationId: string | null };
  on: string;
  assignments: readonly AgreementAssignment[];
  defaults: readonly AgreementDefault[];
  agreements: ReadonlyMap<string, LaborAgreement> | readonly LaborAgreement[];
}): ResolvedAgreement {
  const byId =
    input.agreements instanceof Map
      ? (input.agreements as ReadonlyMap<string, LaborAgreement>)
      : new Map((input.agreements as readonly LaborAgreement[]).map((a) => [a.id, a]));
  const assignment = assignmentOn(input.assignments, input.employee.id, input.on);
  if (assignment?.agreementId) {
    return { agreement: byId.get(assignment.agreementId) ?? null, origin: "employee", assignment };
  }
  const def = defaultAgreementId(input.employee, input.defaults);
  if (!def) return { agreement: null, origin: "fallback", assignment };
  return { agreement: byId.get(def.agreementId) ?? null, origin: def.origin, assignment };
}
