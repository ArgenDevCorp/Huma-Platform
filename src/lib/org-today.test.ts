import { describe, expect, it } from "vitest";
import { DEFAULT_TIMEZONE, addDays, msUntilNextOrgDay, orgDayStart, orgToday } from "./org-today";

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

describe("orgDayStart", () => {
  it("returns local midnight in UTC", () => {
    expect(orgDayStart(DEFAULT_TIMEZONE, "2026-12-05").toISOString()).toBe(
      "2026-12-05T03:00:00.000Z",
    );
    expect(orgDayStart("UTC", "2026-12-05").toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(orgDayStart("Asia/Tokyo", "2026-12-05").toISOString()).toBe("2026-12-04T15:00:00.000Z");
    expect(orgDayStart("Pacific/Kiritimati", "2026-12-05").toISOString()).toBe(
      "2026-12-04T10:00:00.000Z",
    );
  });

  it("puts a 22:30 upload on D before the start of D + 1 (snapshot file count)", () => {
    // 2026-12-04 22:30 in Buenos Aires is stored as 2026-12-05T01:30Z.
    const uploaded = new Date("2026-12-05T01:30:00Z");
    expect(uploaded < orgDayStart(DEFAULT_TIMEZONE, addDays("2026-12-04", 1))).toBe(true);
    expect(uploaded < orgDayStart(DEFAULT_TIMEZONE, "2026-12-04")).toBe(false);
  });
});
