/**
 * Test-only roster: the seeded demo org as `RosterRow[]`, built in memory with the same
 * rules as `scripts/seed-demo.ts` (file numbers, managers). Never import from app code.
 */
import {
  buildDemoRows,
  demoFullName,
  planFileNumbers,
  resolveLead,
  type DemoRow,
} from "./demo-rows";
import type { RosterRow } from "./types";

export type DemoOverride = Partial<Pick<DemoRow, "stage" | "exitDate" | "exit" | "hireDate">> & {
  hireCancelled?: boolean;
};

/** `today` is accepted for symmetry with the hooks; rows carry no lifecycle. */
export function demoRoster(
  _today?: string,
  overrides: Partial<Record<string, DemoOverride>> = {},
): RosterRow[] {
  const demo = buildDemoRows().map((r) => ({ ...r, ...overrides[r.externalRef] }));
  const numbers = planFileNumbers(demo, []);
  const byName = new Map<string, string[]>();
  for (const r of demo) {
    const name = demoFullName(r);
    byName.set(name, [...(byName.get(name) ?? []), r.externalRef]);
  }
  const nameOf = new Map(demo.map((r) => [r.externalRef, demoFullName(r)]));
  return demo.map((r, i) => {
    const managerId = resolveLead(r.leadName, byName);
    return {
      id: r.externalRef,
      fileNumber: numbers[i],
      externalRef: r.externalRef,
      firstName: r.firstName,
      lastName: r.lastName,
      fullName: demoFullName(r),
      workEmail: r.workEmail,
      position: r.position,
      departmentId: r.departmentName,
      departmentName: r.departmentName,
      locationId: r.country ? `${r.country}|${r.city ?? ""}` : null,
      country: r.country,
      city: r.country ? (r.city ?? "") : null,
      managerId,
      managerName: managerId ? (nameOf.get(managerId) ?? null) : null,
      modality: r.modality,
      contractType: null,
      workSchedule: null,
      gender: r.gender,
      genderOther: null,
      birthDate: r.birthDate,
      hireDate: r.hireDate,
      exitDate: r.exitDate,
      stage: r.stage,
      personalEmail: r.personalEmail,
      exitType: r.exitDate && r.exit ? r.exit.exitType : null,
      exitReason: r.exitDate && r.exit ? r.exit.reason : null,
      rehireEligible: null,
      exitStatus: r.exitDate && r.exit ? r.exit.status : null,
      hireCancelled: r.hireCancelled ?? false,
    };
  });
}
