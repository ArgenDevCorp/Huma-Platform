import { describe, expect, it } from "vitest";
import { dayNumber } from "../holidays/day-set";
import { findTemplate, LCT_RULES } from "../labor-agreements/templates";
import type { LaborAgreement } from "../labor-agreements/types";
import {
  countRange,
  inBalancesYear,
  nonWorkedDays,
  personLedger,
  previewAgainstLedger,
  type PersonAbsence,
  type PersonInput,
} from "./period-balance";

const lct: LaborAgreement = {
  id: "lct",
  kind: "law",
  name: "LCT",
  code: null,
  templateKey: "ar_lct",
  countryCode: "AR",
  rules: LCT_RULES,
  notes: null,
  version: 1,
  archivedAt: null,
};
const bancarios: LaborAgreement = {
  ...lct,
  id: "banc",
  name: "Bancarios",
  templateKey: "ar_cct_18_75",
  rules: findTemplate("ar_cct_18_75")!.rules,
};

const person = (p: Partial<PersonInput> = {}): PersonInput => ({
  hireDate: "2015-03-01",
  exitDate: null,
  agreementOn: () => lct,
  daysOff: new Set<number>(),
  missingCatalog: () => [],
  ...p,
});
const vac = (id: string, startOn: string, endOn: string): PersonAbsence => ({
  id,
  startOn,
  endOn,
  halfDay: "none",
  countsAgainstBalance: true,
  countsAsWorked: true,
});

describe("personLedger", () => {
  it("LCT without absences keeps B13's entitlement (11 years → 28 days)", () => {
    const r = personLedger({
      person: person(),
      absences: [],
      adjustments: [],
      ledgerStart: 2026,
      toYear: 2027,
      today: "2026-12-06",
    });
    const p2026 = r.periods.find((p) => p.year === 2026)!;
    expect(p2026.entitlement).toBe(28);
    expect(p2026.unit).toBe("calendar");
    expect(p2026.balance).toBe(28);
    expect(r.meta[0].seniorityYears).toBe(11);
  });

  it("decision 17: 14 days, +5 old adjustment, 10 days in February and 5 in November → 4", () => {
    const r = personLedger({
      person: person({ hireDate: "2024-03-01" }),
      absences: [vac("a", "2026-02-02", "2026-02-11"), vac("b", "2026-11-02", "2026-11-06")],
      adjustments: [{ year: 2026, days: 5, kind: "opening" }],
      ledgerStart: 2026,
      toYear: 2027,
      today: "2026-12-06",
    });
    expect(r.periods.find((p) => p.year === 2026)!.balance).toBe(4);
  });

  it("a vacation in January 2027 takes from period 2026 first", () => {
    const r = personLedger({
      person: person(),
      absences: [vac("a", "2027-01-04", "2027-01-08")],
      adjustments: [],
      ledgerStart: 2026,
      toYear: 2027,
      today: "2026-12-06",
    });
    expect(r.imputations).toEqual([
      { absenceId: "a", year: 2026, days: 5, unit: "calendar", fromCarry: false },
    ]);
  });

  it("on 2027-06-01 the period expires with carry-over; on 2027-05-15 it is still open", () => {
    const input = {
      person: person(),
      absences: [vac("a", "2026-12-14", "2026-12-23")],
      adjustments: [],
      ledgerStart: 2026,
      toYear: 2027,
    };
    const june = personLedger({ ...input, today: "2027-06-01" });
    const p = june.periods.find((x) => x.year === 2026)!;
    // 28 - 10 = 18 left; cap floor((0.3333 × 28 + 0.01) × 2) / 2 = 9 carries, 9 expire.
    expect(p.status).toBe("expired");
    expect(p.carriedOut).toBe(9);
    expect(p.expired).toBe(9);
    expect(june.periods.find((x) => x.year === 2027)!.carriedIn).toEqual({
      days: 9,
      unit: "calendar",
    });
    const may = personLedger({ ...input, today: "2027-05-15" });
    const q = may.periods.find((x) => x.year === 2026)!;
    expect(q.status).toBe("open");
    expect(q.expired).toBe(0);
    expect(q.balance).toBe(18);
  });

  it("an opening adjustment suppresses the automatic carry-over", () => {
    const r = personLedger({
      person: person(),
      absences: [],
      adjustments: [{ year: 2027, days: 3, kind: "opening" }],
      ledgerStart: 2026,
      toYear: 2027,
      today: "2027-06-01",
    });
    const p2027 = r.periods.find((x) => x.year === 2027)!;
    expect(p2027.autoCarryoverSuppressed).toBe(true);
    expect(p2027.carriedIn).toBeNull();
  });

  it("days that do not count as worked can make the period proportional (art. 152)", () => {
    const suspension: PersonAbsence = {
      ...vac("s", "2026-02-02", "2026-09-30"),
      countsAgainstBalance: false,
      countsAsWorked: false,
    };
    const r = personLedger({
      person: person(),
      absences: [suspension],
      adjustments: [],
      ledgerStart: 2026,
      toYear: 2026,
      today: "2026-12-06",
    });
    expect(r.periods[0].proportional).toBe(true);
  });

  it("skips periods before the hire and after the exit", () => {
    const r = personLedger({
      person: person({ hireDate: "2027-02-01" }),
      absences: [],
      adjustments: [],
      ledgerStart: 2026,
      toYear: 2027,
      today: "2026-12-06",
    });
    expect(r.periods.map((p) => p.year)).toEqual([2027]);
  });

  it("flags a business-day period without catalog", () => {
    const r = personLedger({
      person: person({
        hireDate: "2010-03-01",
        agreementOn: () => bancarios,
        missingCatalog: () => [2027],
      }),
      absences: [],
      adjustments: [],
      ledgerStart: 2026,
      toYear: 2026,
      today: "2026-12-06",
    });
    expect(r.meta[0].unit).toBe("business");
    expect(r.meta[0].holidaysMissing).toBe(true);
  });
});

describe("nonWorkedDays", () => {
  it("counts weekdays covered by not-worked absences, half day = 0.5", () => {
    const a: PersonAbsence = {
      id: "x",
      startOn: "2026-12-04",
      endOn: "2026-12-08",
      halfDay: "end",
      countsAgainstBalance: false,
      countsAsWorked: false,
    };
    // Fri 4, Mon 7, Tue 8 (half) = 2.5
    expect(nonWorkedDays([a], "2026-01-01", "2026-12-31", [1, 2, 3, 4, 5])).toBe(2.5);
  });
});

describe("Bancarios with 16 years (T11 case)", () => {
  const daysOff = new Set([dayNumber("2026-12-07"), dayNumber("2026-12-08")]);
  const names = new Map([
    ["2026-12-07", { kind: "nonWorking" as const, names: ["Día no laborable"] }],
    ["2026-12-08", { kind: "holiday" as const, names: ["Inmaculada Concepción"] }],
  ]);

  it("30/11 to 11/12/2026 counts 8 business days", () => {
    const c = countRange({
      request: { startOn: "2026-11-30", endOn: "2026-12-11", halfDay: "none" },
      daysOff,
      names,
      weekdays: bancarios.rules.businessWeekdays,
    });
    expect(c.businessDays).toBe(8);
    expect(c.calendarDays).toBe(12);
    expect(c.holidays.map((h) => h.date)).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("the ledger preview takes 8 business days from period 2026", () => {
    const p = previewAgainstLedger({
      person: person({ hireDate: "2010-03-01", agreementOn: () => bancarios, daysOff }),
      absences: [],
      adjustments: [],
      ledgerStart: 2026,
      today: "2026-10-01",
      request: { startOn: "2026-11-30", endOn: "2026-12-11", halfDay: "none" },
      excludeAbsenceId: null,
    });
    expect(p.imputations).toEqual([{ year: 2026, days: 8, unit: "business" }]);
    expect(p.balance).toEqual({ year: 2026, before: 25, after: 17, unit: "business" });
    expect(p.exceeds).toBe(false);
  });

  it("editing an absence excludes it from the baseline", () => {
    const p = previewAgainstLedger({
      person: person(),
      absences: [vac("old", "2026-11-02", "2026-11-06")],
      adjustments: [],
      ledgerStart: 2026,
      today: "2026-10-01",
      request: { startOn: "2026-11-02", endOn: "2026-11-08", halfDay: "none" },
      excludeAbsenceId: "old",
    });
    expect(p.balance).toEqual({ year: 2026, before: 28, after: 21, unit: "calendar" });
  });
});

describe("inBalancesYear", () => {
  const base = { hireDate: "2026-03-01", exitDate: null, hireCancelled: false };
  it("lists people employed at some point of the year", () => {
    expect(inBalancesYear(base, 2026)).toBe(true);
    expect(inBalancesYear(base, 2025)).toBe(false);
    expect(inBalancesYear({ ...base, exitDate: "2026-06-30" }, 2027)).toBe(false);
    expect(inBalancesYear({ ...base, exitDate: "2027-01-01" }, 2027)).toBe(true);
  });
  it("PL-04: never a cancelled hire, even in the year of the planned hire", () => {
    expect(
      inBalancesYear({ hireDate: "2026-12-20", exitDate: "2026-12-20", hireCancelled: true }, 2026),
    ).toBe(false);
  });
});
