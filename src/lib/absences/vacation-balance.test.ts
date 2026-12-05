import { describe, expect, it } from "vitest";
import {
  absenceDays,
  calendarDays,
  checkAgainstBalance,
  tierDays,
  vacationBalance,
  weekdaysBetween,
  wholeYears,
} from "./vacation-balance";

const vac = (
  startOn: string,
  endOn: string,
  halfDay: "none" | "start" | "end" | "both" = "none",
) => ({
  startOn,
  endOn,
  halfDay,
  countsAgainstBalance: true,
});

describe("helpers", () => {
  it("counts calendar days and weekdays inclusively", () => {
    expect(calendarDays("2026-12-07", "2026-12-13")).toBe(7);
    expect(weekdaysBetween("2026-12-07", "2026-12-13")).toBe(5);
    expect(weekdaysBetween("2026-01-01", "2026-12-31")).toBe(261);
    // Leap year: 366 days, 262 weekdays.
    expect(weekdaysBetween("2024-01-01", "2024-12-31")).toBe(262);
    expect(weekdaysBetween("2026-12-10", "2026-12-01")).toBe(0);
  });

  it("subtracts half days", () => {
    expect(absenceDays(vac("2026-12-14", "2026-12-18"))).toBe(5);
    expect(absenceDays(vac("2026-12-14", "2026-12-18", "end"))).toBe(4.5);
    expect(absenceDays(vac("2026-12-14", "2026-12-18", "both"))).toBe(4);
    expect(absenceDays(vac("2026-12-14", "2026-12-14", "start"))).toBe(0.5);
  });

  it("measures whole years", () => {
    expect(wholeYears("2021-12-31", "2026-12-31")).toBe(5);
    expect(wholeYears("2022-01-01", "2026-12-31")).toBe(4);
    expect(wholeYears("2024-02-29", "2026-12-31")).toBe(2);
  });

  it("maps seniority to the LCT art. 150 tiers (boundaries go to the higher tier)", () => {
    expect([0, 4, 5, 9, 10, 19, 20, 35].map(tierDays)).toEqual([14, 14, 21, 21, 28, 28, 35, 35]);
  });
});

describe("vacationBalance", () => {
  it("gives the full tier to someone who worked the whole year", () => {
    const b = vacationBalance({
      year: 2026,
      hireDate: "2020-03-01",
      absences: [],
      adjustments: [],
    });
    expect(b).toMatchObject({
      seniorityYears: 6,
      tierDays: 21,
      entitlement: 21,
      proportional: false,
    });
    expect(b.balance).toBe(21);
  });

  it("uses the seniority on December 31 (5-year anniversary during the year)", () => {
    const b = vacationBalance({
      year: 2026,
      hireDate: "2021-06-01",
      absences: [],
      adjustments: [],
    });
    expect(b.seniorityYears).toBe(5);
    expect(b.entitlement).toBe(21);
  });

  it("is proportional (1 day per 20 worked) for an October hire", () => {
    const b = vacationBalance({
      year: 2026,
      hireDate: "2026-10-01",
      absences: [],
      adjustments: [],
    });
    expect(b.workedDays).toBe(66);
    expect(b.proportional).toBe(true);
    expect(b.entitlement).toBe(3);
  });

  it("gives the full tier when exactly half or more of the working days were worked", () => {
    // 2026-07-01 → 2026-12-31: 132 weekdays of 261.
    const b = vacationBalance({
      year: 2026,
      hireDate: "2026-07-01",
      absences: [],
      adjustments: [],
    });
    expect(b.workedDays).toBe(132);
    expect(b.proportional).toBe(false);
    expect(b.entitlement).toBe(14);
  });

  it("gives nothing for a hire on December 31 or with fewer than 20 days worked", () => {
    expect(
      vacationBalance({ year: 2026, hireDate: "2026-12-31", absences: [], adjustments: [] })
        .entitlement,
    ).toBe(0);
    const b = vacationBalance({
      year: 2026,
      hireDate: "2026-12-07",
      absences: [],
      adjustments: [],
    });
    expect(b.workedDays).toBe(19);
    expect(b.entitlement).toBe(0);
  });

  it("gives nothing for a year before the hire", () => {
    const b = vacationBalance({
      year: 2025,
      hireDate: "2026-03-01",
      absences: [],
      adjustments: [],
    });
    expect(b.entitlement).toBe(0);
    expect(b.seniorityYears).toBe(0);
  });

  it("handles a leap year", () => {
    const b = vacationBalance({
      year: 2024,
      hireDate: "2024-07-01",
      absences: [],
      adjustments: [],
    });
    // 2024-07-01 → 2024-12-31: 132 weekdays of 262 → exactly half: full tier.
    expect(b.workedDays).toBe(132);
    expect(b.entitlement).toBe(14);
  });

  it("stops counting worked days at an exit during the year", () => {
    const b = vacationBalance({
      year: 2026,
      hireDate: "2020-01-01",
      exitDate: "2026-03-31",
      absences: [],
      adjustments: [],
    });
    expect(b.proportional).toBe(true);
    expect(b.entitlement).toBe(Math.floor(b.workedDays / 20));
  });

  it("subtracts absences that count (by start year) and adds adjustments", () => {
    const b = vacationBalance({
      year: 2026,
      hireDate: "2015-01-10",
      absences: [
        vac("2026-01-05", "2026-01-11"),
        vac("2026-12-28", "2027-01-03", "end"),
        vac("2025-12-29", "2026-01-02"),
        { ...vac("2026-03-02", "2026-03-04"), countsAgainstBalance: false },
      ],
      adjustments: [3, -0.5],
    });
    expect(b.entitlement).toBe(28);
    expect(b.used).toBe(13.5);
    expect(b.adjustments).toBe(2.5);
    expect(b.balance).toBe(17);
  });
});

describe("checkAgainstBalance", () => {
  it("counts calendar days and half days", () => {
    expect(
      checkAgainstBalance({
        balance: 5,
        request: { startOn: "2026-03-02", endOn: "2026-03-08", halfDay: "none" },
      }),
    ).toEqual({ requested: 7, available: 5, exceeds: true });
    expect(
      checkAgainstBalance({
        balance: 1,
        request: { startOn: "2026-03-02", endOn: "2026-03-03", halfDay: "end" },
      }),
    ).toEqual({ requested: 1.5, available: 1, exceeds: true });
  });
  it("does not exceed when equal", () => {
    expect(
      checkAgainstBalance({
        balance: 2,
        request: { startOn: "2026-03-02", endOn: "2026-03-03", halfDay: "none" },
      }).exceeds,
    ).toBe(false);
  });
  it("gives back the edited absence", () => {
    expect(
      checkAgainstBalance({
        balance: 0,
        request: { startOn: "2026-03-02", endOn: "2026-03-04", halfDay: "none" },
        previous: { startOn: "2026-03-02", endOn: "2026-03-03", halfDay: "none" },
      }),
    ).toEqual({ requested: 3, available: 2, exceeds: true });
  });
});
