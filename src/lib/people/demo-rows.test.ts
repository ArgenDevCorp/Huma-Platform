import { describe, expect, it } from "vitest";
import { buildDemoRows, planFileNumbers, resolveLead } from "./demo-rows";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

describe("buildDemoRows", () => {
  const rows = buildDemoRows();

  it("has 329 rows with unique external refs", () => {
    expect(rows).toHaveLength(329);
    expect(new Set(rows.map((r) => r.externalRef)).size).toBe(329);
  });

  it("keeps the ten preset file numbers for E-1042…E-1051", () => {
    const presets = rows.filter((r) => r.fileNumber !== null);
    expect(presets.map((r) => r.fileNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(presets.map((r) => r.externalRef)).toEqual(
      Array.from({ length: 10 }, (_, i) => `E-${1042 + i}`),
    );
  });

  it("has the expected stage counts", () => {
    const count = (s: string) => rows.filter((r) => r.stage === s).length;
    expect(count("active")).toBe(10 + 276 - 3);
    expect(count("offboarding")).toBe(3);
    expect(count("upcoming_hire")).toBe(4);
    expect(count("exited")).toBe(5 + 34);
    expect(count("onboarding")).toBe(0);
  });

  it("satisfies the employees table checks", () => {
    for (const r of rows) {
      const ctx = r.externalRef;
      expect(r.firstName.trim().length, ctx).toBeGreaterThan(0);
      expect(r.firstName.length, ctx).toBeLessThanOrEqual(100);
      expect(r.departmentName.trim().length, ctx).toBeGreaterThan(0);
      expect(r.hireDate, ctx).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (r.birthDate) expect(r.birthDate < r.hireDate, ctx).toBe(true);
      if (r.exitDate) expect(r.exitDate >= r.hireDate, ctx).toBe(true);
      expect(["offboarding", "exited"].includes(r.stage), ctx).toBe(r.exitDate !== null);
      expect(r.exit !== null, ctx).toBe(r.exitDate !== null);
      if (r.workEmail) expect(r.workEmail, ctx).toMatch(EMAIL);
      if (r.personalEmail) expect(r.personalEmail, ctx).toMatch(EMAIL);
      for (const v of [r.position, r.country, r.city, r.leadName]) expect(v, ctx).not.toBe("—");
      if (r.exit) expect(r.exit.reason.trim().length, ctx).toBeGreaterThan(0);
    }
  });

  it("splits names on the first space", () => {
    const ana = rows.find((r) => r.externalRef === "E-1042")!;
    expect([ana.firstName, ana.lastName]).toEqual(["Ana", "Martínez"]);
  });
});

describe("planFileNumbers", () => {
  const rows = buildDemoRows().slice(0, 12);

  it("keeps presets and continues after the max", () => {
    expect(planFileNumbers(rows, [])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("does not reuse taken numbers", () => {
    const out = planFileNumbers(rows, [3, 20]);
    expect(out[2]).toBe(21);
    expect(new Set(out).size).toBe(out.length);
    expect(out).not.toContain(20);
  });
});

describe("resolveLead", () => {
  const byName = new Map([
    ["Ana Martínez", ["a"]],
    ["Twin", ["b", "c"]],
  ]);
  it("needs exactly one match", () => {
    expect(resolveLead("Ana Martínez", byName)).toBe("a");
    expect(resolveLead("Twin", byName)).toBeNull();
    expect(resolveLead("Florencia Méndez", byName)).toBeNull();
    expect(resolveLead(null, byName)).toBeNull();
  });
});
