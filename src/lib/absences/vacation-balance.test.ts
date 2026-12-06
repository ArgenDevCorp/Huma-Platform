import { describe, expect, it } from "vitest";
import {
  absenceDays,
  calendarDays,
  checkAgainstMinimum,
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
});

describe("checkAgainstMinimum (B14 decision 8)", () => {
  it("warns below the minimum and not at or above it", () => {
    expect(checkAgainstMinimum(6, 7).below).toBe(true);
    expect(checkAgainstMinimum(6.5, 7).below).toBe(true);
    expect(checkAgainstMinimum(7, 7).below).toBe(false);
  });
  it("never warns without a minimum", () => {
    expect(checkAgainstMinimum(1, 0).below).toBe(false);
  });
});
