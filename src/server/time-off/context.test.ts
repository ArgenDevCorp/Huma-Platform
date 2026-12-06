import { describe, expect, it } from "vitest";
import type { HolidayEntry } from "@/lib/holidays/types";
import { LCT_RULES } from "@/lib/labor-agreements/templates";
import type { LaborAgreement } from "@/lib/labor-agreements/types";
import { buildTimeOffContext, type TimeOffRows } from "./context";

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
const agr = (id: string, extra: Partial<LaborAgreement["rules"]> = {}): LaborAgreement => ({
  id,
  kind: "cct",
  name: id,
  code: null,
  templateKey: null,
  countryCode: "AR",
  rules: { ...LCT_RULES, ...extra },
  notes: null,
  version: 1,
  archivedAt: null,
});

const rows: TimeOffRows = {
  settings: {
    defaultCountryCode: "AR",
    defaultSubdivisionCode: "AR-B",
    observeNonWorking: false,
    ledgerStartYear: 2026,
  },
  employees: [
    {
      id: "e1",
      departmentId: "admin",
      locationId: "cba",
      hireDate: "2010-01-01",
      exitDate: null,
      contractType: "employee",
    },
    {
      id: "e2",
      departmentId: "ops",
      locationId: "nocode",
      hireDate: "2010-01-01",
      exitDate: null,
      contractType: "employee",
    },
    {
      id: "e3",
      departmentId: "ops",
      locationId: null,
      hireDate: "2010-01-01",
      exitDate: null,
      contractType: "employee",
    },
    {
      id: "e4",
      departmentId: "ops",
      locationId: "mx",
      hireDate: "2010-01-01",
      exitDate: null,
      contractType: "employee",
    },
  ],
  locations: [
    { id: "cba", countryCode: "AR", subdivisionCode: "AR-X" },
    { id: "nocode", countryCode: null, subdivisionCode: null },
    { id: "mx", countryCode: "MX", subdivisionCode: null },
  ],
  entries: [
    entry({ scope: "national", date: "2026-12-08" }),
    entry({ scope: "national", date: "2026-12-07", kind: "nonWorking" }),
    entry({ scope: "subdivision", date: "2026-11-11", subdivisionCode: "AR-B" }),
    entry({ scope: "subdivision", date: "2026-11-10", subdivisionCode: "AR-X" }),
    entry({ scope: "agreement", date: "2026-11-06", agreementId: "bank" }),
  ],
  agreements: [agr("lct"), agr("bank", { nonWorkingDaysOff: true })],
  defaults: [
    { scope: "organization", locationId: null, departmentId: null, agreementId: "lct" },
    { scope: "department", locationId: null, departmentId: "admin", agreementId: "bank" },
  ],
  assignments: [
    {
      id: "a1",
      employeeId: "e3",
      agreementId: "bank",
      effectiveFrom: "2026-11-09",
      category: null,
    },
  ],
};

describe("buildTimeOffContext", () => {
  const ctx = buildTimeOffContext(rows);

  it("agreement precedence (department default)", () => {
    expect(ctx.agreementFor("e1", "2026-12-31")).toMatchObject({
      agreement: { id: "bank" },
      origin: "department",
    });
    expect(ctx.agreementFor("e2", "2026-12-31")).toMatchObject({
      agreement: { id: "lct" },
      origin: "organization",
    });
  });

  it("region fallback: a location without code and no location use the company default", () => {
    expect(ctx.regionFor("e1")).toEqual({ countryCode: "AR", subdivisionCode: "AR-X" });
    expect(ctx.regionFor("e2")).toEqual({ countryCode: "AR", subdivisionCode: "AR-B" });
    expect(ctx.regionFor("e3")).toEqual({ countryCode: "AR", subdivisionCode: "AR-B" });
  });

  it("days off with region and agreement (Bancarios observe non-working days)", () => {
    expect([...ctx.daysOffFor("e1").byDate.keys()].sort()).toEqual([
      "2026-11-06",
      "2026-11-10",
      "2026-12-07",
      "2026-12-08",
    ]);
    expect([...ctx.daysOffFor("e2").byDate.keys()].sort()).toEqual(["2026-11-11", "2026-12-08"]);
  });

  it("an agreement change mid-range changes the agreement days from that date", () => {
    // e3 is LCT until 2026-11-08 (no Bank day on 6/11) and Bancarios from 9/11 (non-working 7/12 off).
    expect([...ctx.daysOffFor("e3").byDate.keys()].sort()).toEqual([
      "2026-11-11",
      "2026-12-07",
      "2026-12-08",
    ]);
  });

  it("missingCatalog: a country without catalog or a year without rows", () => {
    expect(ctx.missingCatalog("e4", "2026-01-01", "2026-12-31")).toEqual([2026]);
    expect(ctx.missingCatalog("e1", "2026-01-01", "2027-12-31")).toEqual([2027]);
    expect(ctx.missingCatalog("e1", "2026-01-01", "2026-12-31")).toEqual([]);
  });
});
