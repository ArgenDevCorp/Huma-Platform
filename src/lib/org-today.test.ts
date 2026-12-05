import { describe, expect, it } from "vitest";
import { DEFAULT_TIMEZONE, addDays, msUntilNextOrgDay, orgToday } from "./org-today";

describe("orgToday", () => {
  // 2026-12-05 01:30 UTC = 2026-12-04 22:30 in Buenos Aires (UTC-3).
  const lateEvening = new Date("2026-12-05T01:30:00Z");

  it("uses the organization's zone, not UTC", () => {
    expect(orgToday(DEFAULT_TIMEZONE, lateEvening)).toBe("2026-12-04");
    expect(orgToday("UTC", lateEvening)).toBe("2026-12-05");
    expect(orgToday("Asia/Tokyo", lateEvening)).toBe("2026-12-05");
  });

  it("falls back to the default zone for an invalid name", () => {
    expect(orgToday("Not/AZone", lateEvening)).toBe("2026-12-04");
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("knows when the org day changes", () => {
    // 22:30 in Buenos Aires: 1 h 30 min to midnight.
    const ms = msUntilNextOrgDay(DEFAULT_TIMEZONE, lateEvening);
    expect(Math.abs(ms - 90 * 60 * 1000)).toBeLessThan(2000);
  });
});
