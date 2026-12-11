import { describe, expect, it } from "vitest";
import { buddyAssignments, buddyNameFor } from "./assignments";
import type { OnboardingBuddy } from "./types";

const buddy = (employeeId: string, buddyName: string): OnboardingBuddy => ({
  id: `b-${employeeId}`,
  employeeId,
  buddyEmployeeId: `e-${buddyName}`,
  buddyName,
  assignedAt: "2026-12-01T10:00:00Z",
  notifiedAt: null,
});

describe("buddyAssignments", () => {
  const hires = [
    { id: "h1", name: "Carla" },
    { id: "h2", name: "Ana" },
    { id: "h3", name: "Bruno" },
  ];

  it("lists every hire with its referente, unassigned first, then by name", () => {
    const out = buddyAssignments(hires, [buddy("h1", "Marta"), buddy("other", "Zoe")]);
    expect(out.rows.map((r) => [r.hireName, r.buddyName])).toEqual([
      ["Ana", null],
      ["Bruno", null],
      ["Carla", "Marta"],
    ]);
    expect(out.assigned).toBe(1);
    expect(out.unassigned).toBe(2);
  });

  it("no hires, no rows", () => {
    expect(buddyAssignments([], [buddy("h1", "Marta")])).toEqual({
      rows: [],
      assigned: 0,
      unassigned: 0,
    });
  });

  it("buddyNameFor finds the live referente", () => {
    expect(buddyNameFor([buddy("h1", "Marta")], "h1")).toBe("Marta");
    expect(buddyNameFor([buddy("h1", "Marta")], "h2")).toBeNull();
    expect(buddyNameFor(undefined, "h1")).toBeNull();
  });
});
