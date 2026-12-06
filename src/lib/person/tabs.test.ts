import { describe, expect, it } from "vitest";
import { APP_MODULES, type AppModule, type ModuleAccess } from "@/lib/people/types";
import { resolvePersonTab, visiblePersonTabs } from "./tabs";

function accessOf(partial: Partial<Record<AppModule, "view" | "edit">>): ModuleAccess {
  const base = Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess;
  return { ...base, ...partial };
}
const ids = (a: ModuleAccess) => visiblePersonTabs(a).map((t) => t.id);

describe("person tabs", () => {
  it("shows tabs per profile", () => {
    const all = Object.fromEntries(APP_MODULES.map((m) => [m, "view"])) as ModuleAccess;
    expect(ids(all)).toEqual([
      "summary",
      "personal",
      "documents",
      "absences",
      "onboarding",
      "history",
      "payslips",
    ]);
    expect(ids(accessOf({ payroll: "view", home: "view", calendar: "view" }))).toEqual([
      "summary",
      "history",
    ]);
    expect(ids(accessOf({ records: "view" }))).toEqual([
      "summary",
      "personal",
      "documents",
      "history",
    ]);
    expect(ids(accessOf({ payroll: "edit" }))).toEqual(["summary", "history", "compensation"]);
    // B15 decision 33: payslips:view alone shows the tab; documents or payroll never do.
    expect(ids(accessOf({ payslips: "view" }))).toEqual(["payslips"]);
    expect(ids(accessOf({ documents: "edit", payroll: "edit" }))).not.toContain("payslips");
  });
  it("falls back to summary", () => {
    expect(resolvePersonTab("documents", accessOf({ payroll: "view" }))).toBe("summary");
    expect(resolvePersonTab("history", accessOf({ records: "view" }))).toBe("history");
    expect(resolvePersonTab("compensation", accessOf({ payroll: "view" }))).toBe("summary");
    expect(resolvePersonTab(undefined, accessOf({ records: "view" }))).toBe("summary");
    expect(resolvePersonTab("personal", accessOf({ records: "view" }))).toBe("personal");
  });
});
