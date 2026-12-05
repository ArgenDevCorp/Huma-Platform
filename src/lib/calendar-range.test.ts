import { describe, expect, it } from "vitest";
import {
  addDays,
  coversDay,
  googleCalendarDates,
  overlapsRange,
  yearsInRange,
} from "./calendar-range";

describe("calendar ranges", () => {
  it("keeps multi-day events that start in the previous month", () => {
    const e = { date: "2026-01-29", endDate: "2026-02-03" };
    expect(overlapsRange(e, "2026-02-01", "2026-02-28")).toBe(true);
    expect(overlapsRange(e, "2026-03-01", "2026-03-31")).toBe(false);
    expect(overlapsRange(e, "2025-12-01", "2025-12-31")).toBe(false);
  });

  it("covers every day of a multi-day event and only its own day otherwise", () => {
    const e = { date: "2026-01-30", endDate: "2026-02-02" };
    expect(coversDay(e, "2026-01-31")).toBe(true);
    expect(coversDay(e, "2026-02-02")).toBe(true);
    expect(coversDay(e, "2026-02-03")).toBe(false);
    expect(coversDay({ date: "2026-02-01" }, "2026-02-01")).toBe(true);
    expect(coversDay({ date: "2026-02-01", endDate: "2026-01-01" }, "2026-01-15")).toBe(false);
  });

  it("lists the years a week crosses", () => {
    expect(yearsInRange("2025-12-29", "2026-01-04")).toEqual([2025, 2026]);
    expect(yearsInRange("2026-03-02", "2026-03-08")).toEqual([2026]);
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2025-12-31", 1)).toBe("2026-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("sends Google Calendar an exclusive end date", () => {
    expect(googleCalendarDates("2026-03-10")).toBe("20260310/20260311");
    expect(googleCalendarDates("2026-03-10", "2026-03-12")).toBe("20260310/20260313");
    expect(googleCalendarDates("2026-12-31", "2026-12-31")).toBe("20261231/20270101");
  });
});
