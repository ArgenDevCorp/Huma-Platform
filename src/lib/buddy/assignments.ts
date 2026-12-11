/**
 * "Who is the referente of whom" (onboarding screen): one row per hire in the onboarding list,
 * with its live referente or none. Unassigned hires go first (they need attention), then by name.
 */
import type { OnboardingBuddy } from "./types";

export type BuddyAssignmentRow = {
  hireId: string;
  hireName: string;
  buddyEmployeeId: string | null;
  buddyName: string | null;
};

export function buddyAssignments(
  hires: readonly { id: string; name: string }[],
  buddies: readonly OnboardingBuddy[],
): { rows: BuddyAssignmentRow[]; assigned: number; unassigned: number } {
  const byHire = new Map(buddies.map((b) => [b.employeeId, b]));
  const rows = hires
    .map((h) => {
      const b = byHire.get(h.id);
      return {
        hireId: h.id,
        hireName: h.name,
        buddyEmployeeId: b?.buddyEmployeeId ?? null,
        buddyName: b?.buddyName ?? null,
      };
    })
    .sort(
      (a, b) =>
        Number(a.buddyName !== null) - Number(b.buddyName !== null) ||
        a.hireName.localeCompare(b.hireName, "es"),
    );
  const assigned = rows.filter((r) => r.buddyName !== null).length;
  return { rows, assigned, unassigned: rows.length - assigned };
}

/** Name of the live referente of one hire, or null. */
export function buddyNameFor(
  buddies: readonly OnboardingBuddy[] | undefined,
  hireId: string,
): string | null {
  return buddies?.find((b) => b.employeeId === hireId)?.buddyName ?? null;
}
