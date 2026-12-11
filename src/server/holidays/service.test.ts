import { describe, expect, it, vi } from "vitest";
import type { HolidayEntry, TimeOffSettings } from "@/lib/holidays/types";

vi.mock("../auth/clients", () => ({ createUserClient: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));

const { calendarHolidays } = await import("./service");

const settings: TimeOffSettings = {
  defaultCountryCode: "AR",
  defaultSubdivisionCode: "AR-B",
  observeNonWorking: true,
  ledgerStartYear: 2026,
};
const entry = (p: Partial<HolidayEntry> & Pick<HolidayEntry, "date" | "scope">): HolidayEntry => ({
  id: `${p.scope}-${p.date}`,
  name: p.date,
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
});
const locations = [
  { id: "caba", region: { countryCode: "AR", subdivisionCode: "AR-C" } },
  { id: "cba", region: { countryCode: "AR", subdivisionCode: "AR-X" } },
];

describe("calendarHolidays", () => {
  it("national days apply to everyone (locationIds null)", () => {
    const out = calendarHolidays({
      entries: [entry({ date: "2026-12-08", scope: "national" })],
      settings,
      locations,
      agreementDays: [],
    });
    expect(out).toEqual([
      expect.objectContaining({
        date: "2026-12-08",
        locationIds: null,
        appliesWithoutLocation: true,
      }),
    ]);
  });

  it("subdivision days list only the locations where they apply", () => {
    const out = calendarHolidays({
      entries: [
        entry({ date: "2026-11-10", scope: "subdivision", subdivisionCode: "AR-C" }),
        entry({ date: "2026-11-11", scope: "subdivision", subdivisionCode: "AR-B" }),
        entry({ date: "2026-11-12", scope: "subdivision", subdivisionCode: "AR-M" }),
      ],
      settings,
      locations,
      agreementDays: [],
    });
    expect(out.map((h) => [h.date, h.locationIds, h.appliesWithoutLocation])).toEqual([
      ["2026-11-10", ["caba"], false],
      // AR-B is the company default: people without a location.
      ["2026-11-11", [], true],
    ]);
  });

  it("the same day in two subdivisions is one row with both locations", () => {
    const out = calendarHolidays({
      entries: [
        entry({
          id: "c",
          date: "2026-11-10",
          scope: "subdivision",
          subdivisionCode: "AR-C",
          name: "Visita",
        }),
        entry({
          id: "x",
          date: "2026-11-10",
          scope: "subdivision",
          subdivisionCode: "AR-X",
          name: "Visita",
        }),
      ],
      settings,
      locations,
      agreementDays: [],
    });
    expect(out.map((h) => [h.date, h.locationIds, h.appliesWithoutLocation])).toEqual([
      ["2026-11-10", ["caba", "cba"], false],
    ]);
  });

  it("non-working days follow the company setting and the exception", () => {
    const base = { date: "2026-12-07", scope: "national" as const, kind: "nonWorking" as const };
    const off = { ...settings, observeNonWorking: false };
    expect(
      calendarHolidays({ entries: [entry(base)], settings: off, locations, agreementDays: [] }),
    ).toEqual([]);
    expect(
      calendarHolidays({
        entries: [entry({ ...base, observed: true })],
        settings: off,
        locations,
        agreementDays: [],
      }),
    ).toHaveLength(1);
  });

  it("company days of a location and agreement days (deduplicated)", () => {
    const out = calendarHolidays({
      entries: [entry({ date: "2026-03-02", scope: "company", locationId: "cba" })],
      settings,
      locations,
      agreementDays: [
        {
          id: "1",
          agreement_id: "a",
          on_date: "2026-11-06",
          name: "Día del Bancario",
          kind: "holiday",
        },
        {
          id: "2",
          agreement_id: "b",
          on_date: "2026-11-06",
          name: "Día del Bancario",
          kind: "holiday",
        },
      ],
    });
    expect(out.map((h) => [h.date, h.scope, h.locationIds])).toEqual([
      ["2026-03-02", "company", ["cba"]],
      ["2026-11-06", "agreement", null],
    ]);
  });
  it("country of each day: catalog entry, location of a company day, default otherwise", () => {
    const out = calendarHolidays({
      entries: [
        entry({ date: "2026-12-08", scope: "national" }),
        entry({ date: "2026-12-08", scope: "national", countryCode: "UY", name: "Día UY" }),
        entry({ date: "2026-03-02", scope: "company", locationId: "uy" }),
        entry({ date: "2026-03-03", scope: "company" }),
      ],
      settings,
      locations: [...locations, { id: "uy", region: { countryCode: "UY", subdivisionCode: null } }],
      agreementDays: [
        { id: "1", agreement_id: "a", on_date: "2026-11-06", name: "Bancario", kind: "holiday" },
      ],
    });
    expect(out.map((h) => [h.date, h.name, h.countryCode])).toEqual([
      ["2026-03-02", "2026-03-02", "UY"],
      ["2026-03-03", "2026-03-03", "AR"],
      ["2026-11-06", "Bancario", "AR"],
      ["2026-12-08", "2026-12-08", "AR"],
      ["2026-12-08", "Día UY", "UY"],
    ]);
  });
});
