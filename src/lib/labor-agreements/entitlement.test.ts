import { describe, expect, it } from "vitest";
import { vacationEntitlement, weekdaysIn } from "./entitlement";
import { findTemplate, LCT_RULES } from "./templates";

/**
 * Golden test (decision 17): every case of src/lib/absences/vacation-balance.test.ts, with the
 * values computed once with B13's vacationBalance and written here by hand. The LCT agreement
 * must give exactly the same entitlement, seniority, proportional flag and worked days.
 */
const GOLDEN: {
  name: string;
  year: number;
  hireDate: string;
  exitDate?: string;
  seniorityYears: number;
  entitlement: number;
  proportional: boolean;
  workedDays: number;
}[] = [
  {
    name: "whole year",
    year: 2026,
    hireDate: "2020-03-01",
    seniorityYears: 6,
    entitlement: 21,
    proportional: false,
    workedDays: 261,
  },
  {
    name: "5-year anniversary",
    year: 2026,
    hireDate: "2021-06-01",
    seniorityYears: 5,
    entitlement: 21,
    proportional: false,
    workedDays: 261,
  },
  {
    name: "October hire",
    year: 2026,
    hireDate: "2026-10-01",
    seniorityYears: 0,
    entitlement: 3,
    proportional: true,
    workedDays: 66,
  },
  {
    name: "exactly half",
    year: 2026,
    hireDate: "2026-07-01",
    seniorityYears: 0,
    entitlement: 14,
    proportional: false,
    workedDays: 132,
  },
  {
    name: "Dec 31 hire",
    year: 2026,
    hireDate: "2026-12-31",
    seniorityYears: 0,
    entitlement: 0,
    proportional: true,
    workedDays: 1,
  },
  {
    name: "under 20 worked",
    year: 2026,
    hireDate: "2026-12-07",
    seniorityYears: 0,
    entitlement: 0,
    proportional: true,
    workedDays: 19,
  },
  {
    name: "year before hire",
    year: 2025,
    hireDate: "2026-03-01",
    seniorityYears: 0,
    entitlement: 0,
    proportional: true,
    workedDays: 0,
  },
  {
    name: "leap year half",
    year: 2024,
    hireDate: "2024-07-01",
    seniorityYears: 0,
    entitlement: 14,
    proportional: false,
    workedDays: 132,
  },
  {
    name: "exit in March",
    year: 2026,
    hireDate: "2020-01-01",
    exitDate: "2026-03-31",
    seniorityYears: 6,
    entitlement: 3,
    proportional: true,
    workedDays: 64,
  },
  {
    name: "28 days tier",
    year: 2026,
    hireDate: "2015-01-10",
    seniorityYears: 11,
    entitlement: 28,
    proportional: false,
    workedDays: 261,
  },
  {
    name: "20 years",
    year: 2026,
    hireDate: "2006-12-31",
    seniorityYears: 20,
    entitlement: 35,
    proportional: false,
    workedDays: 261,
  },
  {
    name: "10 years",
    year: 2026,
    hireDate: "2016-12-31",
    seniorityYears: 10,
    entitlement: 28,
    proportional: false,
    workedDays: 261,
  },
];

describe("vacationEntitlement with LCT — golden test against B13", () => {
  for (const c of GOLDEN) {
    it(c.name, () => {
      const e = vacationEntitlement({
        rules: LCT_RULES,
        seniorityStart: c.hireDate,
        exitDate: c.exitDate ?? null,
        year: c.year,
      });
      expect({
        seniorityYears: e.seniorityYears,
        entitlement: e.days,
        proportional: e.proportional,
        workedDays: e.workedDays,
      }).toEqual({
        seniorityYears: c.seniorityYears,
        entitlement: c.entitlement,
        proportional: c.proportional,
        workedDays: c.workedDays,
      });
      expect(e.unit).toBe("calendar");
    });
  }
});

describe("vacationEntitlement", () => {
  it("subtracts days that do not count as worked (art. 152)", () => {
    const e = vacationEntitlement({
      rules: LCT_RULES,
      seniorityStart: "2026-07-01",
      year: 2026,
      nonWorkedDays: 5,
    });
    expect(e.workedDays).toBe(127);
    expect(e.proportional).toBe(true);
    expect(e.days).toBe(6);
  });

  it("Bancarios with 16 years: 25 business days", () => {
    const bank = findTemplate("ar_cct_18_75")!;
    const e = vacationEntitlement({ rules: bank.rules, seniorityStart: "2010-03-01", year: 2026 });
    expect(e).toMatchObject({ seniorityYears: 16, days: 25, unit: "business" });
  });

  it("no proportional when the divisor is null", () => {
    const e = vacationEntitlement({
      rules: { ...LCT_RULES, proportionalDivisor: null },
      seniorityStart: "2026-10-01",
      year: 2026,
    });
    expect(e).toMatchObject({ proportional: false, days: 14 });
  });

  it("counts weekdays with the agreement's weekdays", () => {
    expect(weekdaysIn("2026-12-07", "2026-12-13", [1, 2, 3, 4, 5])).toBe(5);
    expect(weekdaysIn("2026-12-07", "2026-12-13", [1, 2, 3, 4, 5, 6])).toBe(6);
    expect(weekdaysIn("2026-01-01", "2026-12-31", [1, 2, 3, 4, 5])).toBe(261);
  });
});
