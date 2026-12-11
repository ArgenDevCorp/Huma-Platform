import { describe, expect, it } from "vitest";
import {
  activePreset,
  endOfMonth,
  isValidPeriod,
  minusMonths,
  monthYearOf,
  monthYearRange,
  periodYears,
  nextRangeDraft,
  presetRange,
  rangeForSelects,
} from "./period";

const TODAY = "2026-12-11";

describe("presetRange", () => {
  it("ends every preset today", () => {
    expect(presetRange("thisMonth", TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(presetRange("thisYear", TODAY)).toEqual({ from: "2026-01-01", to: TODAY });
    expect(presetRange("last3", TODAY)).toEqual({ from: "2026-09-12", to: TODAY });
    expect(presetRange("last6", TODAY)).toEqual({ from: "2026-06-12", to: TODAY });
    expect(presetRange("last12", TODAY)).toEqual({ from: "2025-12-12", to: TODAY });
  });

  it("clamps month ends instead of overflowing into the next month", () => {
    // 31 May - 3 months = 28 Feb, so the rolling 3 months start on 1 March.
    expect(presetRange("last3", "2026-05-31")).toEqual({ from: "2026-03-01", to: "2026-05-31" });
    // Leap year: 31 May 2024 - 3 months = 29 Feb.
    expect(presetRange("last3", "2024-05-31")).toEqual({ from: "2024-03-01", to: "2024-05-31" });
    // Crosses the year: 28 Feb closes February, so the 6 months are Sep to Feb.
    expect(presetRange("last6", "2026-02-28")).toEqual({ from: "2025-09-01", to: "2026-02-28" });
    expect(presetRange("last12", "2024-02-29")).toEqual({ from: "2023-03-01", to: "2024-02-29" });
  });

  it("takes whole months when today is the last day of a 30-day or shorter month", () => {
    // Never a day of a fourth / seventh month (31 Mar, 31 Dec, 31 Jan, 31 Aug).
    expect(presetRange("last3", "2026-06-30")).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect(presetRange("last6", "2026-06-30")).toEqual({ from: "2026-01-01", to: "2026-06-30" });
    expect(presetRange("last3", "2026-04-30")).toEqual({ from: "2026-02-01", to: "2026-04-30" });
    expect(presetRange("last6", "2026-09-30")).toEqual({ from: "2026-04-01", to: "2026-09-30" });
    expect(presetRange("last3", "2026-02-28")).toEqual({ from: "2025-12-01", to: "2026-02-28" });
  });

  it("keeps the day for mid-month and late days of long months", () => {
    expect(presetRange("last3", "2026-06-15")).toEqual({ from: "2026-03-16", to: "2026-06-15" });
    // 29 / 30 May minus 3 months clamp to 28 Feb: the range starts on 1 Mar, never on 28 Feb.
    expect(presetRange("last3", "2026-05-29")).toEqual({ from: "2026-03-01", to: "2026-05-29" });
    expect(presetRange("last3", "2026-05-30")).toEqual({ from: "2026-03-01", to: "2026-05-30" });
    expect(presetRange("last3", "2026-06-29")).toEqual({ from: "2026-03-30", to: "2026-06-29" });
  });

  it("never moves the start backwards as today moves forward", () => {
    let day = "2023-01-01";
    let prev = { last3: "", last6: "", last12: "" };
    while (day <= "2026-12-31") {
      const next = {
        last3: presetRange("last3", day).from,
        last6: presetRange("last6", day).from,
        last12: presetRange("last12", day).from,
      };
      for (const k of ["last3", "last6", "last12"] as const) expect(next[k] >= prev[k]).toBe(true);
      prev = next;
      const d = new Date(`${day}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      day = d.toISOString().slice(0, 10);
    }
  });

  it("this month on the 1st is a single day", () => {
    expect(presetRange("thisMonth", "2026-03-01")).toEqual({
      from: "2026-03-01",
      to: "2026-03-01",
    });
  });
});

describe("minusMonths / endOfMonth", () => {
  it("clamps the day", () => {
    expect(minusMonths("2026-03-31", 1)).toBe("2026-02-28");
    expect(minusMonths("2026-01-15", 1)).toBe("2025-12-15");
    expect(minusMonths("2026-01-31", 13)).toBe("2024-12-31");
    expect(endOfMonth(2024, 2)).toBe("2024-02-29");
    expect(endOfMonth(2026, 12)).toBe("2026-12-31");
  });
});

describe("activePreset", () => {
  it("finds the preset that matches exactly", () => {
    expect(activePreset(presetRange("last6", TODAY), TODAY)).toBe("last6");
    expect(activePreset({ from: "2026-01-01", to: TODAY }, TODAY)).toBe("thisYear");
    expect(activePreset({ from: "2026-01-02", to: TODAY }, TODAY)).toBeNull();
  });
});

describe("isValidPeriod", () => {
  it("needs both days, from ≤ to ≤ today", () => {
    expect(isValidPeriod({ from: "2026-01-01", to: TODAY }, TODAY)).toBe(true);
    expect(isValidPeriod({ from: TODAY, to: TODAY }, TODAY)).toBe(true);
    expect(isValidPeriod({ from: "2026-02-01" }, TODAY)).toBe(false);
    expect(isValidPeriod({ from: "2026-03-01", to: "2026-02-01" }, TODAY)).toBe(false);
    expect(isValidPeriod({ from: "2026-01-01", to: "2026-12-12" }, TODAY)).toBe(false);
    expect(isValidPeriod({ from: "2018-12-31", to: "2019-01-31" }, TODAY)).toBe(false);
  });
});

describe("month / year selects", () => {
  it("builds the month or the year, cut at today", () => {
    expect(monthYearRange(2026, "2", TODAY)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthYearRange(2026, "12", TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(monthYearRange(2025, "all", TODAY)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(monthYearRange(2026, "all", TODAY)).toEqual({ from: "2026-01-01", to: TODAY });
  });

  it("has no range for a month that has not begun", () => {
    expect(monthYearRange(2026, "12", "2026-11-30")).toBeNull();
    expect(rangeForSelects(2026, "12", "2026-11-30")).toEqual({
      from: "2026-01-01",
      to: "2026-11-30",
    });
  });

  it("shows the month and year only when the period is exactly theirs", () => {
    expect(monthYearOf({ from: "2026-01-01", to: TODAY }, TODAY)).toEqual({
      year: "2026",
      month: "all",
    });
    expect(monthYearOf({ from: "2025-01-01", to: "2025-12-31" }, TODAY)).toEqual({
      year: "2025",
      month: "all",
    });
    expect(monthYearOf({ from: "2026-03-01", to: "2026-03-31" }, TODAY)).toEqual({
      year: "2026",
      month: "3",
    });
    expect(monthYearOf({ from: "2026-12-01", to: TODAY }, TODAY)).toEqual({
      year: "2026",
      month: "12",
    });
    // Custom ranges: the selects show their placeholder.
    expect(monthYearOf(presetRange("last3", TODAY), TODAY)).toEqual({ year: null, month: null });
    expect(monthYearOf({ from: "2026-03-01", to: "2026-03-30" }, TODAY)).toEqual({
      year: null,
      month: null,
    });
  });

  it("offers the years from 2019 to today's, newest first", () => {
    const years = periodYears(TODAY);
    expect(years[0]).toBe(2026);
    expect(years.at(-1)).toBe(2019);
    expect(years).toHaveLength(8);
  });
});

describe("nextRangeDraft", () => {
  it("starts a new range when the current one is complete", () => {
    expect(nextRangeDraft({ from: "2026-01-01", to: TODAY }, "2026-06-01")).toEqual({
      from: "2026-06-01",
      to: undefined,
    });
    expect(nextRangeDraft({}, "2026-06-01")).toEqual({ from: "2026-06-01", to: undefined });
  });

  it("closes the range with the second click, in either order", () => {
    expect(nextRangeDraft({ from: "2026-06-01" }, "2026-08-31")).toEqual({
      from: "2026-06-01",
      to: "2026-08-31",
    });
    expect(nextRangeDraft({ from: "2026-06-01" }, "2026-03-15")).toEqual({
      from: "2026-03-15",
      to: "2026-06-01",
    });
    expect(nextRangeDraft({ from: "2026-06-01" }, "2026-06-01")).toEqual({
      from: "2026-06-01",
      to: "2026-06-01",
    });
  });
});
