import { describe, expect, it } from "vitest";
import { bucketFor, buildMatrix, expandCell, monthBounds } from "./heatmap";
import type { CoverageGrid } from "./types";

const cell = (
  available: number,
  scheduled: number,
  nonWorking: "rest" | "holiday" | null = null,
) => ({ available, scheduled, nonWorking });

describe("bucketFor", () => {
  it("uses the exact ratio", () => {
    expect(bucketFor(cell(100, 100))).toBe("full");
    expect(bucketFor(cell(90, 100))).toBe("high");
    expect(bucketFor(cell(89.9, 100))).toBe("mid");
    expect(bucketFor(cell(75, 100))).toBe("mid");
    expect(bucketFor(cell(74.9, 100))).toBe("low");
    expect(bucketFor(cell(50, 100))).toBe("low");
    expect(bucketFor(cell(49.9, 100))).toBe("critical");
    expect(bucketFor(cell(0, 0, "rest"))).toBe("off");
    expect(bucketFor(cell(3, 10, "holiday"))).toBe("off");
  });
  it("2,499.5 of 2,500 is high, not full (pct rounds to 100.0)", () => {
    expect(bucketFor(cell(2499.5, 2500))).toBe("high");
  });
});

describe("monthBounds", () => {
  it("handles leap years and December", () => {
    expect(monthBounds(2028, 1)).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthBounds(2027, 11)).toEqual({ from: "2027-12-01", to: "2027-12-31" });
  });
});

describe("expandCell", () => {
  it("expands a valid tuple", () => {
    expect(expandCell([10, 10, 0, 0, 1, 0, 9, 90, null, true, false], "2027-03-01")).toMatchObject({
      day: "2027-03-01",
      available: 9,
      pct: 90,
      ruleApplies: true,
      breached: false,
    });
  });
  it("rejects a wrong length or type", () => {
    expect(() => expandCell([10, 10, 0, 0, 1, 0, 9, 90, null, true], "2027-03-01")).toThrow();
    expect(() =>
      expandCell([10, "10", 0, 0, 1, 0, 9, 90, null, true, false], "2027-03-01"),
    ).toThrow();
  });
});

describe("buildMatrix", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const grid: CoverageGrid = {
    from: "2027-03-01",
    to: "2027-03-02",
    kind: "department",
    tooLarge: false,
    cellCount: 4,
    groups: [
      {
        id: B,
        name: "Soporte",
        rule: null,
        cells: [[1, 1, 0, 0, 0, 0, 1, 100, null, false, false], null],
      },
      {
        id: A,
        name: "Admin",
        rule: null,
        cells: [null, [2, 2, 0, 0, 1, 0, 1, 50, null, false, false]],
      },
    ],
    blackouts: [
      {
        id: "b1",
        name: "Todos",
        note: null,
        startOn: "2027-03-01",
        endOn: "2027-03-01",
        mode: "warn",
        appliesToAll: true,
        departmentIds: [],
      },
      {
        id: "b2",
        name: "Solo A",
        note: null,
        startOn: "2027-03-02",
        endOn: "2027-03-02",
        mode: "warn",
        appliesToAll: false,
        departmentIds: [A],
      },
    ],
  };
  it("fills gaps, sorts and maps key dates per group", () => {
    const m = buildMatrix(grid);
    expect(m.days).toEqual(["2027-03-01", "2027-03-02"]);
    expect(m.rows.map((r) => r.name)).toEqual(["Admin", "Soporte"]);
    expect(m.rows[0].cells[0]).toBeNull();
    expect(m.rows[1].cells[1]).toBeNull();
    expect(m.rows[0].blackouts[0]?.map((b) => b.id)).toEqual(["b1"]);
    expect(m.rows[1].blackouts[0]?.map((b) => b.id)).toEqual(["b1"]);
    expect(m.rows[0].blackouts[1]?.map((b) => b.id)).toEqual(["b2"]);
    expect(m.rows[1].blackouts[1]).toBeNull();
  });
});
