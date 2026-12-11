import { describe, expect, it } from "vitest";
import { APP_MODULES, type ModuleAccess } from "@/lib/people/types";
import { agreementAccess, agreementRowActions } from "./access";

const acc = (over: Partial<ModuleAccess> = {}): ModuleAccess => ({
  ...(Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess),
  ...over,
});

describe("agreementRowActions (Convenios)", () => {
  it("absences view only: can open rules and union days read-only, nothing else", () => {
    expect(agreementRowActions(acc({ absences: "view" }), false)).toEqual({
      rules: "view",
      days: "view",
      assign: false,
      archive: false,
    });
  });
  it("absences edit: edits, assigns and archives", () => {
    expect(agreementRowActions(acc({ absences: "edit" }), false)).toEqual({
      rules: "edit",
      days: "edit",
      assign: true,
      archive: true,
    });
    // An archived agreement is not assigned (only restored).
    expect(agreementRowActions(acc({ absences: "edit" }), true).assign).toBe(false);
  });
  it("payroll or records edit assign but never edit the agreement itself", () => {
    for (const over of [{ payroll: "edit" }, { records: "edit" }] as const) {
      expect(agreementRowActions(acc(over), false)).toEqual({
        rules: "view",
        days: "view",
        assign: true,
        archive: false,
      });
    }
  });
  it("edit matches the server's editors (absences only)", () => {
    expect(agreementAccess(acc({ calendar: "edit", payroll: "edit" })).canEdit).toBe(false);
    expect(agreementAccess(acc({ absences: "edit" })).canEdit).toBe(true);
  });
});
