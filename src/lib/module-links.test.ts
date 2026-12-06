import { describe, expect, it } from "vitest";
import { canFollowLink, moduleForPath } from "./module-links";
import type { ModuleAccess } from "@/lib/people/types";

const access = {
  onboarding: "none",
  offboarding: "view",
  calendar: "edit",
} as unknown as ModuleAccess;

describe("moduleForPath", () => {
  it("maps dashboard paths to modules", () => {
    expect(moduleForPath("/dashboard/calendar")).toBe("calendar");
    expect(moduleForPath("/dashboard/payslips")).toBe("payslips");
    expect(moduleForPath("/dashboard/onboarding?person=1")).toBe("onboarding");
    expect(moduleForPath("/dashboard")).toBeNull();
    expect(moduleForPath("/dashboard/unknown")).toBeNull();
  });
});

describe("canFollowLink", () => {
  it("hides links only to modules with access none", () => {
    expect(canFollowLink(access, "/dashboard/onboarding")).toBe(false);
    expect(canFollowLink(access, "/dashboard/offboarding")).toBe(true);
    expect(canFollowLink(access, "/dashboard/calendar")).toBe(true);
    expect(canFollowLink(access, "/login")).toBe(true);
  });
});

describe("canFollowLink for the org chart", () => {
  it("needs payroll or records access", () => {
    const none = { payroll: "none", records: "none" } as unknown as ModuleAccess;
    const records = { payroll: "none", records: "view" } as unknown as ModuleAccess;
    const payroll = { payroll: "edit", records: "none" } as unknown as ModuleAccess;
    expect(canFollowLink(none, "/dashboard/org-chart")).toBe(false);
    expect(canFollowLink(records, "/dashboard/org-chart")).toBe(true);
    expect(canFollowLink(payroll, "/dashboard/org-chart?focus=1")).toBe(true);
  });
});

describe("people (B22)", () => {
  const none = { payroll: "none", records: "none" } as unknown as ModuleAccess;
  it("needs payroll or records view", () => {
    for (const path of ["/dashboard/people", "/dashboard/people/abc"]) {
      expect(canFollowLink({ ...none, payroll: "view" }, path)).toBe(true);
      expect(canFollowLink({ ...none, records: "view" }, path)).toBe(true);
      expect(canFollowLink(none, path)).toBe(false);
    }
  });
});
