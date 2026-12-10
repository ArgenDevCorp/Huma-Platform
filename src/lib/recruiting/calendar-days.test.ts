import { describe, expect, it } from "vitest";
import { calendarDayDiff, daysInStage } from "./calendar-days";

const tz = "America/Argentina/Buenos_Aires";

describe("calendarDayDiff", () => {
  it("counts calendar days, not 24-hour blocks", () => {
    // 23:30 two days back and 00:30 now (Buenos Aires): 25 hours, but two calendar days.
    expect(
      calendarDayDiff(new Date("2026-12-09T02:30:00Z"), new Date("2026-12-10T03:30:00Z"), tz),
    ).toBe(2);
    // 20 hours earlier on the previous calendar day is "yesterday".
    expect(
      calendarDayDiff(new Date("2026-12-09T13:00:00Z"), new Date("2026-12-10T09:00:00Z"), tz),
    ).toBe(1);
    expect(
      calendarDayDiff(new Date("2026-12-10T12:00:00Z"), new Date("2026-12-10T20:00:00Z"), tz),
    ).toBe(0);
  });
});

describe("daysInStage", () => {
  it("is zero on the day the application entered the stage", () => {
    expect(daysInStage("2026-12-10T12:00:00Z", new Date("2026-12-10T20:00:00Z"), tz)).toBe(0);
  });
  it("counts whole calendar days since then", () => {
    expect(daysInStage("2026-12-01T12:00:00Z", new Date("2026-12-10T20:00:00Z"), tz)).toBe(9);
  });
  it("never goes negative or breaks on a bad date", () => {
    expect(daysInStage("2026-12-11T12:00:00Z", new Date("2026-12-10T20:00:00Z"), tz)).toBe(0);
    expect(daysInStage("not a date")).toBe(0);
  });
});
