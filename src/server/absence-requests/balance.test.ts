import { describe, expect, it } from "vitest";
import { findTemplate } from "@/lib/labor-agreements/templates";
import { parseBalanceInputs, previewRequest, requestBalance } from "./balance";

const bancarios = findTemplate("ar_cct_18_75")!.rules;

/** Raw `vacation_balance_inputs` with the Bancarios agreement as the company default. */
function raw(hireDate: string, extra: Record<string, unknown> = {}) {
  return {
    employeeId: "e1",
    hireDate,
    exitDate: null,
    ledgerStartYear: 2026,
    agreements: [
      {
        id: "banc",
        kind: "cct",
        name: "Bancarios",
        template_key: "ar_cct_18_75",
        tiers: bancarios.tiers,
        seniority_cutoff: bancarios.seniorityCutoff,
        proportional_divisor: bancarios.proportionalDivisor,
        business_weekdays: bancarios.businessWeekdays,
      },
    ],
    defaults: [
      { scope: "organization", location_id: null, department_id: null, agreement_id: "banc" },
    ],
    assignments: [],
    daysOff: [],
    catalogYears: [2026, 2027, 2028],
    absences: [],
    adjustments: [],
    pending: [],
    ...extra,
  };
}

const week = { startOn: "2026-03-02", endOn: "2026-03-08", halfDay: "none" as const };

describe("previewRequest: request days follow the period's tier (parity with SQL)", () => {
  it("20 years at December 31 (15 at the start): 7 calendar days", () => {
    const inputs = parseBalanceInputs(raw("2006-09-01"))!;
    const p = previewRequest({
      inputs,
      today: "2026-01-15",
      request: week,
      countsAgainstBalance: true,
      minRequestDays: 7,
      vacationWarningsOn: false,
    });
    expect(p).toMatchObject({ days: 7, balanceDays: 7, unit: "calendar" });
  });

  it("15 years at December 31 (14 at the start): 5 business days, unit business", () => {
    const inputs = parseBalanceInputs(raw("2011-09-01"))!;
    const p = previewRequest({
      inputs,
      today: "2026-01-15",
      request: week,
      countsAgainstBalance: false,
      minRequestDays: 0,
      vacationWarningsOn: false,
    });
    expect(p).toMatchObject({ days: 5, unit: "business" });
  });
});

describe("parseBalanceInputs: not-worked days come aggregated", () => {
  it("the per-weekday aggregate gives the same entitlement as the dated rows", () => {
    // Hired in 2026: 150 not-worked weekdays leave less than half the year worked (art. 151).
    const dated = parseBalanceInputs(
      raw("2020-01-01", {
        absences: [
          {
            id: "s",
            startOn: "2026-01-05",
            endOn: "2026-08-02",
            halfDay: "none",
            countsAgainstBalance: false,
            countsAsWorked: false,
          },
        ],
      }),
    )!;
    // Same days as weekday counts: 2026-01-05..2026-08-02 has 150 weekdays, 30 per weekday.
    const aggregated = parseBalanceInputs(
      raw("2020-01-01", {
        nonWorked: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          year: 2026,
          weekday,
          days: 30,
        })),
      }),
    )!;
    const a = requestBalance(dated, 2026, "2026-12-01")!;
    const b = requestBalance(aggregated, 2026, "2026-12-01")!;
    expect(a.entitlement).toBeLessThan(21);
    expect(b.entitlement).toBe(a.entitlement);
  });
});
