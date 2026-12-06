import { describe, expect, it } from "vitest";
import { absenceDays } from "../absences/vacation-balance";
import {
  applicableDaysOff,
  countDays,
  dayNumber,
  isBusinessDay,
  isoDate,
  isoWeekday,
  nextBusinessDay,
  resolveRegion,
  toDaySet,
} from "./day-set";
import type { HolidayEntry } from "./types";

const WEEK = [1, 2, 3, 4, 5];

function entry(p: Partial<HolidayEntry> & Pick<HolidayEntry, "date" | "scope">): HolidayEntry {
  return {
    id: `${p.scope}-${p.date}-${p.name ?? ""}`,
    name: p.name ?? p.date,
    kind: "holiday",
    category: null,
    countryCode: p.scope === "national" || p.scope === "subdivision" ? "AR" : null,
    subdivisionCode: null,
    locationId: null,
    agreementId: null,
    originalDate: null,
    status: "confirmed",
    observed: null,
    ...p,
  };
}

// Same fixtures as supabase/tests/database/b17_holidays.test.sql (docs/B17-DESIGN.md §6).
const CATALOG: HolidayEntry[] = [
  entry({ scope: "national", date: "2099-03-02", name: "Nacional" }),
  entry({ scope: "subdivision", date: "2099-03-03", subdivisionCode: "AR-X", name: "Córdoba" }),
  entry({ scope: "subdivision", date: "2099-03-04", subdivisionCode: "AR-C", name: "CABA" }),
  entry({ scope: "national", date: "2099-03-05", kind: "nonWorking", name: "Puente" }),
  entry({ scope: "national", date: "2099-03-06", name: "Malvinas" }),
  entry({ scope: "national", date: "2099-03-06", kind: "nonWorking", name: "Jueves Santo" }),
  entry({ scope: "company", date: "2099-03-10", name: "Día de la empresa" }),
  entry({
    scope: "company",
    date: "2099-03-11",
    kind: "nonWorking",
    locationId: "loc-cba",
    name: "Patrono",
  }),
];
const SETTINGS = { defaultCountryCode: "AR", defaultSubdivisionCode: "AR-B" };

const summary = (m: Map<string, { date: string; kind: string }>) =>
  [...m.values()]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((d) => `${d.date.slice(5)}:${d.kind}`)
    .join(",");

describe("day numbers", () => {
  it("round-trips and knows the weekday", () => {
    expect(isoDate(dayNumber("2026-12-07"))).toBe("2026-12-07");
    expect(isoWeekday(dayNumber("2026-12-07"))).toBe(1);
    expect(isoWeekday(dayNumber("2026-12-13"))).toBe(7);
    expect(isoWeekday(0)).toBe(4);
  });
});

describe("resolveRegion", () => {
  it("falls back to the company default and then AR", () => {
    expect(resolveRegion({ location: null, settings: SETTINGS })).toEqual({
      countryCode: "AR",
      subdivisionCode: "AR-B",
    });
    expect(
      resolveRegion({ location: { countryCode: null, subdivisionCode: null }, settings: SETTINGS }),
    ).toEqual({ countryCode: "AR", subdivisionCode: "AR-B" });
    expect(resolveRegion({ location: null, settings: null })).toEqual({
      countryCode: "AR",
      subdivisionCode: null,
    });
  });
  it("a location without subdivision uses the default subdivision of the same country", () => {
    expect(
      resolveRegion({ location: { countryCode: "AR", subdivisionCode: null }, settings: SETTINGS }),
    ).toEqual({ countryCode: "AR", subdivisionCode: "AR-B" });
    expect(
      resolveRegion({ location: { countryCode: "MX", subdivisionCode: null }, settings: SETTINGS }),
    ).toEqual({ countryCode: "MX", subdivisionCode: null });
    expect(
      resolveRegion({
        location: { countryCode: "AR", subdivisionCode: "AR-X" },
        settings: SETTINGS,
      }),
    ).toEqual({ countryCode: "AR", subdivisionCode: "AR-X" });
  });
});

describe("applicableDaysOff — parity cases P1 to P6", () => {
  const base = { entries: CATALOG, agreementId: null, observeNonWorking: true };
  it("P1: Córdoba location", () => {
    const m = applicableDaysOff({
      ...base,
      region: { countryCode: "AR", subdivisionCode: "AR-X" },
      locationId: "loc-cba",
    });
    expect(summary(m)).toBe(
      "03-02:holiday,03-03:holiday,03-05:nonWorking,03-06:holiday,03-10:holiday,03-11:nonWorking",
    );
    expect(m.get("2099-03-06")?.names).toEqual(["Malvinas", "Jueves Santo"]);
  });
  it("P2: CABA location does not get AR-X nor the Córdoba location day", () => {
    const m = applicableDaysOff({
      ...base,
      region: { countryCode: "AR", subdivisionCode: "AR-C" },
      locationId: "loc-caba",
    });
    expect(summary(m)).toBe(
      "03-02:holiday,03-04:holiday,03-05:nonWorking,03-06:holiday,03-10:holiday",
    );
  });
  it("P3: no location uses the company default", () => {
    const region = resolveRegion({ location: null, settings: SETTINGS });
    const m = applicableDaysOff({ ...base, region, locationId: null });
    expect(summary(m)).toBe("03-02:holiday,03-05:nonWorking,03-06:holiday,03-10:holiday");
  });
  it("P4: a country without catalog only gets company days", () => {
    const m = applicableDaysOff({
      ...base,
      region: { countryCode: "MX", subdivisionCode: null },
      locationId: "loc-mx",
    });
    expect(summary(m)).toBe("03-10:holiday");
  });
  it("P5: observeNonWorking off drops non-working days", () => {
    const m = applicableDaysOff({
      ...base,
      observeNonWorking: false,
      region: { countryCode: "AR", subdivisionCode: "AR-C" },
      locationId: "loc-caba",
    });
    expect(summary(m)).toBe("03-02:holiday,03-04:holiday,03-06:holiday,03-10:holiday");
  });
  it("P6: a per-date exception wins over the company setting", () => {
    const entries = CATALOG.map((e) => (e.date === "2099-03-05" ? { ...e, observed: true } : e));
    const m = applicableDaysOff({
      ...base,
      entries,
      observeNonWorking: false,
      region: { countryCode: "AR", subdivisionCode: "AR-C" },
      locationId: "loc-caba",
    });
    expect(m.has("2099-03-05")).toBe(true);
  });
  it("A1: non_working_days_off = true observes even if the company does not", () => {
    const m = applicableDaysOff({
      ...base,
      observeNonWorking: false,
      agreementNonWorkingDaysOff: true,
      region: { countryCode: "AR", subdivisionCode: null },
      locationId: null,
    });
    expect(m.get("2099-03-05")?.kind).toBe("nonWorking");
  });
  it("A2: an agreement day only applies with that agreement", () => {
    const entries = [
      ...CATALOG,
      entry({ scope: "agreement", date: "2099-03-09", agreementId: "bank", name: "Bancario" }),
    ];
    const region = { countryCode: "AR", subdivisionCode: null };
    expect(
      applicableDaysOff({ ...base, entries, region, locationId: null, agreementId: "bank" }).has(
        "2099-03-09",
      ),
    ).toBe(true);
    expect(
      applicableDaysOff({ ...base, entries, region, locationId: null, agreementId: "uom" }).has(
        "2099-03-09",
      ),
    ).toBe(false);
  });
  it("2/4/2026: Malvinas and Holy Thursday is one holiday", () => {
    const m = applicableDaysOff({
      ...base,
      entries: [
        entry({ scope: "national", date: "2026-04-02", kind: "nonWorking", name: "Jueves Santo" }),
        entry({ scope: "national", date: "2026-04-02", name: "Malvinas" }),
      ],
      observeNonWorking: false,
      region: { countryCode: "AR", subdivisionCode: null },
      locationId: null,
    });
    expect(m.get("2026-04-02")?.kind).toBe("holiday");
  });
});

describe("countDays", () => {
  const off = toDaySet([{ date: "2026-12-08" }, { date: "2026-12-07" }]);
  it("calendar days reproduce absenceDays", () => {
    const cases = [
      { startOn: "2026-12-14", endOn: "2026-12-18", halfDay: "none" as const },
      { startOn: "2026-12-14", endOn: "2026-12-18", halfDay: "end" as const },
      { startOn: "2026-12-14", endOn: "2026-12-18", halfDay: "both" as const },
      { startOn: "2026-12-14", endOn: "2026-12-14", halfDay: "start" as const },
      { startOn: "2026-12-05", endOn: "2026-12-13", halfDay: "none" as const },
    ];
    for (const c of cases) expect(countDays(c, "calendar", off, WEEK)).toBe(absenceDays(c));
  });
  it("business days skip weekends and days off", () => {
    // 30/11 to 11/12/2026: 10 weekdays minus 7/12 and 8/12 = 8.
    expect(
      countDays(
        { startOn: "2026-11-30", endOn: "2026-12-11", halfDay: "none" },
        "business",
        off,
        WEEK,
      ),
    ).toBe(8);
  });
  it("a half day on a non-business border does not subtract", () => {
    expect(
      countDays(
        { startOn: "2026-12-05", endOn: "2026-12-09", halfDay: "start" },
        "business",
        off,
        WEEK,
      ),
    ).toBe(1);
    expect(
      countDays(
        { startOn: "2026-12-09", endOn: "2026-12-10", halfDay: "end" },
        "business",
        off,
        WEEK,
      ),
    ).toBe(1.5);
  });
  it("a range of only days off is 0 business days and N calendar days", () => {
    const r = { startOn: "2026-12-07", endOn: "2026-12-08", halfDay: "none" as const };
    expect(countDays(r, "business", off, WEEK)).toBe(0);
    expect(countDays(r, "calendar", off, WEEK)).toBe(2);
  });
});

describe("isBusinessDay / nextBusinessDay", () => {
  it("a Monday holiday moves to Tuesday", () => {
    const off = toDaySet([{ date: "2026-12-07" }]);
    expect(isBusinessDay("2026-12-07", off, WEEK)).toBe(false);
    expect(nextBusinessDay("2026-12-07", off, WEEK)).toBe("2026-12-08");
    expect(nextBusinessDay("2026-12-05", toDaySet([]), WEEK)).toBe("2026-12-07");
  });
});
