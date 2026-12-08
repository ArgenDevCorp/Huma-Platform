import { describe, expect, it } from "vitest";
import { dayNumber, isBusinessDay, toDaySet } from "../holidays/day-set";
import {
  carryoverCap,
  type CountsFn,
  type LedgerAbsence,
  type LedgerPeriodInput,
  vacationLedger,
} from "./ledger";
import type { DayUnit } from "./types";

const WEEK = [1, 2, 3, 4, 5];

function period(
  year: number,
  entitlement: number,
  extra: Partial<LedgerPeriodInput> = {},
): LedgerPeriodInput {
  return {
    year,
    agreementId: "lct",
    unit: "calendar",
    weekdays: WEEK,
    entitlement,
    proportional: false,
    windowStart: "10-01",
    windowEnd: "04-30",
    expires: true,
    expiryMonthDay: "05-31",
    carryoverMaxRatio: 0.3333,
    ...extra,
  };
}

const vac = (
  id: string,
  startOn: string,
  endOn: string,
  halfDay: LedgerAbsence["halfDay"] = "none",
) => ({
  id,
  startOn,
  endOn,
  halfDay,
});

const countsWith = (off: string[] = []): CountsFn => {
  const set = toDaySet(off.map((date) => ({ date })));
  return (day: number, unit: DayUnit, weekdays: readonly number[]) =>
    unit === "calendar" || isBusinessDay(day, set, weekdays);
};

describe("carryoverCap (decision 12)", () => {
  it("rounds down to half a day with tolerance", () => {
    expect([21, 14, 28, 35].map((d) => carryoverCap(0.3333, d))).toEqual([7, 4.5, 9, 11.5]);
    expect(carryoverCap(1, 14)).toBe(14);
  });
});

describe("vacationLedger", () => {
  it("golden (decision 17): 14 days, opening +5, 10 in February and 5 in November → 4", () => {
    const r = vacationLedger({
      periods: [period(2026, 14), period(2027, 14)],
      absences: [vac("a", "2026-02-02", "2026-02-11"), vac("b", "2026-11-02", "2026-11-06")],
      adjustments: [{ year: 2026, days: 5, kind: "opening" }],
      counts: countsWith(),
      today: "2026-12-06",
      ledgerStart: 2026,
    });
    expect(r.periods[0]).toMatchObject({
      year: 2026,
      balance: 4,
      used: 15,
      adjustments: 5,
      status: "open",
    });
    expect(r.periods[0].usedInAdvance).toBe(10);
    expect(r.periods[1].status).toBe("upcoming");
  });

  it("a January vacation of N consumes period N-1", () => {
    const r = vacationLedger({
      periods: [period(2026, 14), period(2027, 14)],
      absences: [vac("a", "2027-01-04", "2027-01-10")],
      adjustments: [],
      counts: countsWith(),
      today: "2026-12-06",
      ledgerStart: 2026,
    });
    expect(r.periods[0].used).toBe(7);
    expect(r.periods[1].used).toBe(0);
    expect(r.imputations).toEqual([
      { absenceId: "a", year: 2026, days: 7, unit: "calendar", fromCarry: false },
    ]);
  });

  it("July of N with N-1 expired: carry-over first, then N in advance; 21 → cap 7", () => {
    const r = vacationLedger({
      periods: [period(2026, 21), period(2027, 21)],
      absences: [vac("a", "2027-07-05", "2027-07-14")],
      adjustments: [],
      counts: countsWith(),
      today: "2027-08-01",
      ledgerStart: 2026,
    });
    expect(r.periods[0]).toMatchObject({
      status: "expired",
      carriedOut: 7,
      expired: 14,
      balance: 0,
    });
    expect(r.periods[1].carriedIn).toEqual({ days: 7, unit: "calendar" });
    expect(r.periods[1]).toMatchObject({
      usedFromCarry: 7,
      used: 3,
      usedInAdvance: 3,
      balance: 18,
    });
  });

  it("14 days carry 4.5; the carry-over never carries again", () => {
    const r = vacationLedger({
      periods: [period(2026, 14), period(2027, 14), period(2028, 14)],
      absences: [],
      adjustments: [],
      counts: countsWith(),
      today: "2028-07-01",
      ledgerStart: 2026,
    });
    expect(r.periods[0]).toMatchObject({ carriedOut: 4.5, expired: 9.5 });
    // 2027: own 14 → cap 4.5 carried; its 4.5 carry-in expires.
    expect(r.periods[1]).toMatchObject({ carriedOut: 4.5, expired: 14 });
    expect(r.periods[2].carriedIn).toEqual({ days: 4.5, unit: "calendar" });
  });

  it("an opening or carryover adjustment suppresses the automatic carry-over", () => {
    const r = vacationLedger({
      periods: [period(2026, 21), period(2027, 21)],
      absences: [],
      adjustments: [{ year: 2027, days: 3, kind: "carryover" }],
      counts: countsWith(),
      today: "2027-07-01",
      ledgerStart: 2026,
    });
    expect(r.periods[0]).toMatchObject({ carriedOut: 0, expired: 21 });
    expect(r.periods[1]).toMatchObject({
      autoCarryoverSuppressed: true,
      carriedIn: null,
      balance: 24,
    });
  });

  it("the rest of a day the carry-over cannot cover goes to the same period's own pool", () => {
    // 2026 carries 4.5 into 2027 (cap 0.3333 × 14). 2027 uses 4 of that carry in July; the
    // February 2028 day takes the last 0.5 of carry and the other 0.5 from 2027's own pool, not
    // from 2028 in advance (decision 14).
    const r = vacationLedger({
      periods: [period(2026, 14), period(2027, 14), period(2028, 14)],
      absences: [
        vac("a", "2026-11-02", "2026-11-10", "end"),
        vac("b", "2027-07-05", "2027-07-08"),
        vac("c", "2028-02-07", "2028-02-07"),
      ],
      adjustments: [],
      counts: countsWith(),
      today: "2028-03-01",
      ledgerStart: 2026,
    });
    expect(r.imputations.filter((i) => i.absenceId === "c")).toEqual([
      { absenceId: "c", year: 2027, days: 0.5, unit: "calendar", fromCarry: true },
      { absenceId: "c", year: 2027, days: 0.5, unit: "calendar", fromCarry: false },
    ]);
    const p2027 = r.periods.find((p) => p.year === 2027)!;
    const p2028 = r.periods.find((p) => p.year === 2028)!;
    expect(p2027).toMatchObject({ used: 0.5, usedFromCarry: 4.5, balance: 13.5 });
    expect(p2028).toMatchObject({ used: 0, usedInAdvance: 0, balance: 14 });
  });

  it("a carry-over day that does not count in its unit is not taken from the own pool either", () => {
    // Business-day carry-over into a calendar period: a Saturday does not count for the carry
    // and the day is skipped (the carry-over is used first, in its origin unit).
    const r = vacationLedger({
      periods: [period(2026, 14, { unit: "business", carryoverMaxRatio: 1 }), period(2027, 14)],
      absences: [vac("s", "2027-06-05", "2027-06-05")],
      adjustments: [],
      counts: countsWith(),
      today: "2027-07-01",
      ledgerStart: 2026,
    });
    expect(r.imputations).toEqual([]);
    expect(r.periods.find((p) => p.year === 2027)).toMatchObject({ used: 0, usedFromCarry: 0 });
  });

  it("half a calendar carry-over day on a Saturday of a business period: the rest is not charged", () => {
    // 2026 (calendar) leaves 0.5 day of carry-over into 2027 (business). On a Saturday the
    // carry-over counts the day, takes its 0.5 and the other half does not count in business days.
    const r = vacationLedger({
      periods: [period(2026, 14, { carryoverMaxRatio: 1 }), period(2027, 14, { unit: "business" })],
      absences: [vac("a", "2026-11-02", "2026-11-15", "end"), vac("s", "2027-06-05", "2027-06-05")],
      adjustments: [],
      counts: countsWith(),
      today: "2027-07-01",
      ledgerStart: 2026,
    });
    expect(r.imputations.filter((i) => i.absenceId === "s")).toEqual([
      { absenceId: "s", year: 2027, days: 0.5, unit: "calendar", fromCarry: true },
    ]);
    expect(r.periods.find((p) => p.year === 2027)).toMatchObject({ used: 0, usedFromCarry: 0.5 });
  });

  it("without balance the day goes negative on the newest period", () => {
    const r = vacationLedger({
      periods: [period(2026, 2)],
      absences: [vac("a", "2026-12-14", "2026-12-17")],
      adjustments: [],
      counts: countsWith(),
      today: "2026-12-06",
      ledgerStart: 2026,
    });
    expect(r.periods[0].balance).toBe(-2);
  });

  it("mixed units count day by day; a calendar carry-over into a business period is used in calendar days", () => {
    const r = vacationLedger({
      periods: [period(2026, 14), period(2027, 25, { unit: "business", agreementId: "bank" })],
      absences: [vac("a", "2027-06-04", "2027-06-13")],
      adjustments: [],
      counts: countsWith(),
      today: "2027-07-01",
      ledgerStart: 2026,
    });
    // 4/6 (Fri) .. 8/6: 5 calendar days from the 4.5 carry-over (the 5th day half), then business.
    expect(r.periods[1].carriedIn).toEqual({ days: 4.5, unit: "calendar" });
    expect(r.periods[1].usedFromCarry).toBe(4.5);
    // Remaining: half of 8/6 (Tue) + 9,10,11 (Wed–Fri) business; 12–13 weekend → 3.5 business.
    expect(r.periods[1].used).toBe(3.5);
  });

  it("business days skip holidays", () => {
    const r = vacationLedger({
      periods: [period(2026, 25, { unit: "business" })],
      absences: [vac("a", "2026-11-30", "2026-12-11")],
      adjustments: [],
      counts: countsWith(["2026-12-07", "2026-12-08"]),
      today: "2026-11-01",
      ledgerStart: 2026,
    });
    expect(r.periods[0].used).toBe(8);
  });

  it("half days", () => {
    const r = vacationLedger({
      periods: [period(2026, 14)],
      absences: [vac("a", "2026-12-14", "2026-12-18", "both")],
      adjustments: [],
      counts: countsWith(),
      today: "2026-12-01",
      ledgerStart: 2026,
    });
    expect(r.periods[0].used).toBe(4);
  });

  it("with expires = false it accumulates", () => {
    const r = vacationLedger({
      periods: [period(2026, 14, { expires: false }), period(2027, 14, { expires: false })],
      absences: [],
      adjustments: [],
      counts: countsWith(),
      today: "2028-01-10",
      ledgerStart: 2026,
    });
    expect(r.periods.map((p) => p.balance)).toEqual([14, 14]);
    expect(r.periods[0].status).toBe("open");
  });

  it("with ratio 1 it carries everything", () => {
    const r = vacationLedger({
      periods: [period(2026, 14, { carryoverMaxRatio: 1 }), period(2027, 14)],
      absences: [],
      adjustments: [],
      counts: countsWith(),
      today: "2027-07-01",
      ledgerStart: 2026,
    });
    expect(r.periods[0]).toMatchObject({ carriedOut: 14, expired: 0 });
  });

  it("ledgerStart ignores absences before January 1 of that year and counts February", () => {
    const r = vacationLedger({
      periods: [period(2025, 14), period(2026, 14)],
      absences: [vac("old", "2025-12-29", "2026-01-02"), vac("feb", "2026-02-02", "2026-02-03")],
      adjustments: [],
      counts: countsWith(),
      today: "2026-06-01",
      ledgerStart: 2026,
    });
    expect(r.periods).toHaveLength(1);
    expect(r.periods[0].used).toBe(4);
  });

  it("today before May 31: N-1 open without expired; July vacations go after the expiry", () => {
    const r = vacationLedger({
      periods: [period(2026, 21), period(2027, 21)],
      absences: [vac("jul", "2027-07-05", "2027-07-09")],
      adjustments: [],
      counts: countsWith(),
      today: "2027-05-15",
      ledgerStart: 2026,
    });
    expect(r.periods[0]).toMatchObject({
      status: "open",
      expired: 0,
      expiring: 14,
      carriedOut: 7,
      carryoverProjected: true,
      balance: 21,
    });
    expect(r.periods[1]).toMatchObject({ usedFromCarry: 5, used: 0 });
  });

  it("the preview excludes the absence being edited", () => {
    const base = {
      periods: [period(2026, 14)],
      absences: [vac("a", "2026-12-14", "2026-12-18")],
      adjustments: [],
      counts: countsWith(),
      today: "2026-12-01",
      ledgerStart: 2026,
    };
    expect(vacationLedger(base).periods[0].balance).toBe(9);
    expect(vacationLedger({ ...base, excludeAbsenceId: "a" }).periods[0].balance).toBe(14);
  });

  it("performance: 2,000 people × 3 periods × 30 days stays fast", () => {
    const counts = countsWith(["2026-12-08"]);
    const t0 = performance.now();
    for (let p = 0; p < 2000; p++) {
      vacationLedger({
        periods: [period(2026, 14), period(2027, 14), period(2028, 14)],
        absences: [
          vac(`${p}a`, "2026-12-01", "2026-12-15"),
          vac(`${p}b`, "2027-07-01", "2027-07-15"),
        ],
        adjustments: [],
        counts,
        today: "2027-08-01",
        ledgerStart: 2026,
      });
    }
    expect(performance.now() - t0).toBeLessThan(1500);
  });

  it("day numbers are consistent", () => {
    expect(dayNumber("2026-01-01")).toBe(20454);
  });
});
