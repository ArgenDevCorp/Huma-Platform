import { describe, expect, it } from "vitest";
import { cellText } from "./list-cells";
import type { RosterRow } from "./types";

const row = (over: Partial<RosterRow>): RosterRow => ({
  id: "e1",
  fileNumber: 1,
  externalRef: null,
  firstName: "A",
  lastName: "B",
  fullName: "A B",
  workEmail: null,
  position: null,
  departmentId: "d1",
  departmentName: "Ops",
  locationId: null,
  country: null,
  city: null,
  managerId: null,
  managerName: null,
  modality: "remote",
  contractType: null,
  workSchedule: null,
  gender: null,
  genderOther: null,
  birthDate: null,
  hireDate: "2026-01-01",
  exitDate: null,
  stage: "active",
  personalEmail: null,
  exitType: null,
  exitReason: null,
  rehireEligible: null,
  exitStatus: null,
  hireCancelled: false,
  ...over,
});

const ctx = {
  t: (key: string, vars?: Record<string, string | number>) =>
    vars ? `${key}:${JSON.stringify(vars)}` : key,
  locale: "es-AR",
  today: "2026-12-11",
};

describe("cellText tenure", () => {
  it("counts the days since the hire date", () => {
    expect(cellText(row({ hireDate: "2026-12-01" }), "tenure", ctx)).toBe(
      'peopleList.tenureDays:{"days":10}',
    );
  });

  it("an upcoming hire shows a dash instead of 0 days", () => {
    expect(cellText(row({ hireDate: "2027-01-05", stage: "upcoming_hire" }), "tenure", ctx)).toBe(
      "—",
    );
  });

  it("counts up to the exit date for someone who left", () => {
    expect(cellText(row({ hireDate: "2026-01-01", exitDate: "2026-01-31" }), "tenure", ctx)).toBe(
      'peopleList.tenureDays:{"days":30}',
    );
  });
});
