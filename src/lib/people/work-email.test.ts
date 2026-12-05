import { describe, expect, it } from "vitest";
import { hireInput } from "./schemas";
import { resolveWorkEmail } from "./work-email";

const base = {
  employee: {
    firstName: "Maxi",
    lastName: "Sinco",
    position: "Dev",
    departmentName: "IT",
    modality: "remote",
    contractType: "other",
    workSchedule: "full_time",
    hireDate: "2026-12-01",
  },
  personal: { hasChildren: false, hasUniversity: false, personalEmail: "maxi@example.com" },
  startOnboarding: false,
} as const;

describe("resolveWorkEmail", () => {
  it("returns null when nothing was typed (never a guessed address)", () => {
    expect(resolveWorkEmail("")).toBeNull();
    expect(resolveWorkEmail("   ")).toBeNull();
  });
  it("keeps exactly what the user typed, trimmed and lowercased", () => {
    expect(resolveWorkEmail("  Maxi@Company.com ")).toBe("maxi@company.com");
  });
  it("never produces an @huma.app address", () => {
    expect(resolveWorkEmail("")?.endsWith("@huma.app")).not.toBe(true);
  });
});

describe("hireInput work email", () => {
  it("accepts a hire without work email", () => {
    expect(hireInput.safeParse(base).success).toBe(true);
  });
  it("accepts a typed work email", () => {
    const r = hireInput.safeParse({
      ...base,
      employee: { ...base.employee, workEmail: "maxi@company.com" },
    });
    expect(r.success).toBe(true);
  });
  it("rejects an invalid work email", () => {
    const r = hireInput.safeParse({ ...base, employee: { ...base.employee, workEmail: "nope" } });
    expect(r.success).toBe(false);
  });
});
