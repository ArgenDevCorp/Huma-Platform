import { describe, expect, it } from "vitest";
import {
  billingCycle,
  monthlyCharges,
  planById,
  planChangeQuote,
  settleBilling,
  type Billing,
} from "@/lib/billing";

const essential = planById("essential"),
  pro = planById("pro"),
  humaplus = planById("humaplus");
const visa = { brand: "Visa", last4: "4242", countryCode: "AR" };

describe("billingCycle", () => {
  it("runs from the last charge day to the next one", () => {
    expect(billingCycle("2026-03-15", "2026-10-30")).toEqual({
      start: "2026-10-15",
      next: "2026-11-15",
      totalDays: 31,
      daysLeft: 16,
    });
  });
  it("uses the last day of shorter months", () => {
    expect(billingCycle("2026-01-31", "2026-02-10")).toMatchObject({
      start: "2026-01-31",
      next: "2026-02-28",
    });
  });
  it("on a charge day, the new cycle starts today", () => {
    expect(billingCycle("2026-03-15", "2026-11-15")).toMatchObject({
      start: "2026-11-15",
      next: "2026-12-15",
      daysLeft: 30,
    });
  });
});

describe("planChangeQuote", () => {
  it("charges today the prorated difference for the current number of collaborators", () => {
    // 50 employees: Esencial USD 175 → Pro USD 275
    const q = planChangeQuote(essential, pro, "2026-03-15", "2026-10-30", 50);
    expect(q.kind).toBe("upgrade");
    expect([q.fromPrice, q.nextAmount]).toEqual([175, 275]);
    expect(q.amount).toBe(Math.round((((275 - 175) * 16) / 31) * 100) / 100);
  });
  it("applies each plan's minimum", () => {
    // 10 employees: minimums of USD 150 and USD 250
    const q = planChangeQuote(essential, pro, "2026-03-15", "2026-10-30", 10);
    expect([q.fromPrice, q.nextAmount]).toEqual([150, 250]);
  });
  it("schedules a downgrade for the next charge, with nothing charged today", () => {
    const q = planChangeQuote(humaplus, pro, "2026-03-15", "2026-10-30", 50);
    expect(q).toMatchObject({
      kind: "downgrade",
      amount: 0,
      effective: "2026-11-15",
      nextAmount: 275,
    });
  });
});

describe("settleBilling", () => {
  it("adds the monthly charges that came due, priced by collaborators", () => {
    const b: Billing = {
      since: "2026-03-15",
      method: visa,
      history: monthlyCharges("2026-03-15", "2026-10-30", pro, 80),
    };
    expect(b.history).toHaveLength(8);
    const s = settleBilling(b, "pro", "2026-12-20", 80);
    expect(s.billing.history.slice(-2)).toEqual([
      { date: "2026-11-15", concept: "Plan Pro · mensual (80 colaboradores)", usd: 440 },
      { date: "2026-12-15", concept: "Plan Pro · mensual (80 colaboradores)", usd: 440 },
    ]);
  });
  it("applies a scheduled downgrade on its date, including old plan ids", () => {
    const b: Billing = {
      since: "2026-03-15",
      method: visa,
      history: monthlyCharges("2026-03-15", "2026-10-30", humaplus, 30),
      scheduled: { planId: "start" as never, on: "2026-11-15" },
    };
    const s = settleBilling(b, "humaplus", "2026-11-16", 30);
    expect(s.planId).toBe("essential");
    expect(s.applied?.name).toBe("Esencial");
    expect(s.billing.scheduled).toBeUndefined();
    expect(s.billing.history.at(-1)).toMatchObject({ date: "2026-11-15", usd: 150 });
  });
});
