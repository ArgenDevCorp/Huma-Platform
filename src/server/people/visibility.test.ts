import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));

import { presetMatrix } from "@/lib/admin/permission-presets";
import { APP_MODULES, type AppModule, type ModuleAccess, type RosterRow } from "@/lib/people/types";
import { assertPeopleQueryAllowed, peopleVisibility, redactRosterRow } from "./visibility";

function accessOf(partial: Partial<Record<AppModule, "view" | "edit">>): ModuleAccess {
  const base = Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess;
  return { ...base, ...partial };
}
const fromPreset = (p: "read_only" | "hr" | "leader") =>
  ({ ...accessOf({}), ...presetMatrix(p) }) as ModuleAccess;
const owner = Object.fromEntries(APP_MODULES.map((m) => [m, "edit"])) as ModuleAccess;

describe("peopleVisibility (decision 11)", () => {
  it.each([
    [
      "owner",
      owner,
      { list: true, exitDetails: true, personal: true, files: true, sensitive: true },
    ],
    [
      "hr",
      fromPreset("hr"),
      { list: true, exitDetails: true, personal: true, files: true, sensitive: true },
    ],
    [
      "leader",
      fromPreset("leader"),
      { list: true, exitDetails: true, personal: false, files: false, sensitive: false },
    ],
    [
      "read_only",
      fromPreset("read_only"),
      { list: true, exitDetails: true, personal: true, files: true, sensitive: false },
    ],
    [
      "records:view",
      accessOf({ records: "view" }),
      { list: true, exitDetails: false, personal: true, files: true, sensitive: false },
    ],
    [
      "payroll:edit",
      accessOf({ payroll: "edit" }),
      { list: true, exitDetails: true, personal: false, files: false, sensitive: false },
    ],
    [
      "absences:view",
      accessOf({ absences: "view" }),
      { list: false, exitDetails: false, personal: false, files: false, sensitive: false },
    ],
  ])("%s", (_name, access, expected) => {
    expect(peopleVisibility(access)).toEqual(expected);
  });
});

const row = {
  id: "e1",
  fullName: "Ana",
  exitDate: "2026-01-01",
  personalEmail: "a@x.com",
  exitType: "voluntary",
  exitReason: "Mudanza",
  rehireEligible: true,
  exitStatus: "completed",
} as unknown as RosterRow;

describe("redactRosterRow", () => {
  it("clears only the exit details without permission", () => {
    expect(redactRosterRow(row, { exitDetails: false })).toEqual({
      ...row,
      exitType: null,
      exitReason: null,
      rehireEligible: null,
      exitStatus: null,
    });
    expect(redactRosterRow(row, { exitDetails: true })).toBe(row);
  });
});

describe("assertPeopleQueryAllowed", () => {
  const q = (filters: object, key = "name") => ({ filters, sort: { key, asc: true } }) as never;
  const no = peopleVisibility(accessOf({ records: "view" }));
  it.each([
    ["reason filter", q({ reason: "x" })],
    ["exitType filter", q({ exitType: "voluntary" })],
    ["exitType sort", q({}, "exitType")],
    ["reason sort", q({}, "reason")],
    ["rehireable sort", q({}, "rehireable")],
  ])("rejects %s without exitDetails", (_n, input) => {
    expect(() => assertPeopleQueryAllowed(input, no)).toThrow("forbidden");
  });
  it("accepts them with offboarding:view and plain queries without", () => {
    const off = peopleVisibility(accessOf({ records: "view", offboarding: "view" }));
    expect(() => assertPeopleQueryAllowed(q({ reason: "x" }, "rehireable"), off)).not.toThrow();
    expect(() => assertPeopleQueryAllowed(q({ country: "AR" }, "name"), no)).not.toThrow();
  });
});
