import { describe, expect, it } from "vitest";
import { orgToday } from "@/lib/org-today";
import { absentPeriodRange, weekStart } from "./periods";

describe("absent panel periods", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // Monday
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday
    expect(weekStart("2027-01-01")).toBe("2026-12-28"); // across the year
  });

  it("builds today, this week and next week", () => {
    expect(absentPeriodRange("today", "2026-12-10")).toEqual({
      from: "2026-12-10",
      to: "2026-12-10",
    });
    expect(absentPeriodRange("week", "2026-12-10")).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
    });
    expect(absentPeriodRange("next_week", "2026-12-10")).toEqual({
      from: "2026-12-14",
      to: "2026-12-20",
    });
  });

  it("uses the organization's day, not UTC", () => {
    // 2026-12-14 01:00 UTC is still Sunday 13 in Buenos Aires (UTC-3).
    const now = new Date("2026-12-14T01:00:00Z");
    const ba = orgToday("America/Argentina/Buenos_Aires", now);
    expect(ba).toBe("2026-12-13");
    expect(absentPeriodRange("week", ba).from).toBe("2026-12-07");
    expect(absentPeriodRange("week", orgToday("Europe/Madrid", now)).from).toBe("2026-12-14");
  });
});
