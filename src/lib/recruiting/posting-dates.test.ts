import { describe, expect, it } from "vitest";
import { addDays, orgDayStart, orgToday } from "@/lib/org-today";
import { closingDay } from "./posting-dates";

describe("posting closing date", () => {
  const zone = "America/Argentina/Buenos_Aires";
  it("stores the end of the chosen day in the org zone and shows that same day", () => {
    const closesAt = orgDayStart(zone, addDays("2027-03-12", 1)).toISOString();
    expect(closesAt).toBe("2027-03-13T03:00:00.000Z");
    expect(orgToday(zone, new Date(Date.parse(closesAt) - 1))).toBe("2027-03-12");
    expect(closingDay(closesAt, "es", zone)).toBe("12 de marzo");
    expect(closingDay(closesAt, "en", zone)).toBe("March 12");
  });
  it("falls back to the default zone for an invalid one", () => {
    expect(closingDay("2027-03-13T03:00:00.000Z", "es", "Not/AZone")).toBe("12 de marzo");
  });
});
