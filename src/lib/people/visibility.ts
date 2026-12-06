/**
 * B22 visibility matrix (docs/plan/B22-unificacion-legajo-nomina.md, decision 11). Pure and
 * client-safe: the server applies it (src/server/people/visibility.ts), the screens mirror it.
 */
import type { AccessLevel, AppModule, ModuleAccess } from "./types";

export type PeopleVisibility = {
  /** "Personas" list, profile page, KPIs and CSV. */
  list: boolean;
  /** Exit type, reason, rehire eligibility and exit status (decision 13). */
  exitDetails: boolean;
  /** `employee_personal` (decision 12). */
  personal: boolean;
  /** Record files and the printable sheet. */
  files: boolean;
  /** Decrypted sensitive data, on demand and audited (decision 14). */
  sensitive: boolean;
};

const RANK: Record<AccessLevel, number> = { none: 0, view: 1, edit: 2 };

/** Whether `access` has at least `level` on any of `modules`. */
export function hasAny(access: ModuleAccess, modules: readonly AppModule[], level: AccessLevel) {
  return modules.some((m) => RANK[access[m] ?? "none"] >= RANK[level]);
}

export function peopleVisibility(access: ModuleAccess): PeopleVisibility {
  return {
    list: hasAny(access, ["payroll", "records"], "view"),
    exitDetails: hasAny(access, ["payroll", "offboarding", "analytics"], "view"),
    personal: hasAny(access, ["records"], "view"),
    files: hasAny(access, ["records"], "view"),
    sensitive: hasAny(access, ["records"], "edit"),
  };
}
