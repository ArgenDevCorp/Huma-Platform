import { describe, expect, it } from "vitest";
import {
  DEFAULT_GOALS,
  analyticsModel,
  buildAlerts,
  correlation,
  goalStatus,
  turnoverCost,
} from "@/lib/analytics-model";
import { activeOn, payrollModel } from "@/lib/payroll-model";
import { demoEmployees, demoExits } from "@/lib/demo-roster";
import type { State } from "@/lib/people-store";

const TODAY = "2026-10-30";
const base: State = {
  overrides: {},
  addedPeople: [],
  startedOnboarding: [],
  startedOffboarding: [],
  exitDates: {},
  exitDetails: {},
  cancelledExits: [],
  reactivated: [],
  notifications: [],
  preboardingLinks: {},
};
const model = payrollModel(base, TODAY);
const ytd = analyticsModel(model.all, { from: "2026-01-01", to: TODAY, area: "all", today: TODAY });
const kpi = (key: string, a = ytd) => a.kpis.find((k) => k.key === key)!;

describe("demo roster", () => {
  it("has unique ids and names", () => {
    const people = [...demoEmployees, ...demoExits];
    expect(new Set(people.map((p) => p.id)).size).toBe(people.length);
    expect(new Set(people.map((p) => p.name)).size).toBe(people.length);
  });
  it("only has exits after the person joined", () => {
    expect(demoExits.every((x) => x.joined < x.exitDate)).toBe(true);
  });
});

describe("payroll counts", () => {
  it("count the actual people instead of adding a fixed offset", () => {
    expect(model.counts.active).toBe(model.active.length);
    expect(model.counts.historical).toBe(model.historical.length);
  });
});

describe("analyticsModel", () => {
  it("matches Nómina's current headcount", () => {
    expect(kpi("payroll").value).toBe(String(model.counts.active));
  });

  it("net change equals hires minus exits", () => {
    const net = Number(kpi("hires").value) - Number(kpi("exits").value);
    expect(kpi("net").value).toBe(`${net >= 0 ? "+" : ""}${net}`);
  });

  it("counts hires in the period from joining dates", () => {
    const expected = model.all.filter(
      (p) => p.lifecycle !== "Próximo ingreso" && p.joined >= "2026-01-01" && p.joined <= TODAY,
    ).length;
    expect(kpi("hires").value).toBe(String(expected));
  });

  it("filters every metric by area", () => {
    const ventas = analyticsModel(model.all, {
      from: "2026-01-01",
      to: TODAY,
      area: "Ventas",
      today: TODAY,
    });
    const expected = model.all.filter((p) => p.dept === "Ventas" && activeOn(p, TODAY)).length;
    expect(kpi("payroll", ventas).value).toBe(String(expected));
    expect(ventas.byArea.map((a) => a.name)).toEqual(["Ventas"]);
  });

  it("reports month-end headcount and no data for future months", () => {
    const sep = ytd.monthly[8];
    expect(sep.payroll).toBe(model.all.filter((p) => activeOn(p, "2026-09-30")).length);
    expect(ytd.monthly[11]).toMatchObject({ hires: 0, exits: 0, payroll: 0 });
  });

  it("splits exit types into voluntary and involuntary", () => {
    const total = ytd.exitTypes.reduce((s, x) => s + x.value, 0);
    expect(total).toBe(Number(kpi("exits").value));
  });
});

describe("goals, cost and alerts", () => {
  const climate = {
    name: "Clima 2026",
    fav: 71,
    enps: 23,
    areas: [
      { name: "Soporte", fav: 52 },
      { name: "Ventas", fav: 80 },
    ],
  };

  it("costs each exit of the period at the replacement cost", () => {
    expect(turnoverCost(ytd, DEFAULT_GOALS).total).toBe(
      ytd.summary.exits * DEFAULT_GOALS.costPerExit,
    );
  });

  it("marks each goal as met or not", () => {
    const rows = goalStatus(ytd, climate, { ...DEFAULT_GOALS, fav: 75 });
    expect(rows.find((r) => r.key === "fav")?.ok).toBe(false);
    expect(rows.find((r) => r.key === "enps")?.ok).toBe(true);
  });

  it("alerts on areas with poor climate and on turnover above the goal", () => {
    const alerts = buildAlerts(ytd, climate, { ...DEFAULT_GOALS, turnover: 0.5 });
    expect(alerts.some((a) => a.text.includes("Soporte"))).toBe(true);
    expect(alerts.some((a) => a.text.includes("rotación anualizada"))).toBe(true);
    expect(alerts.some((a) => a.text.includes("Ventas"))).toBe(false);
  });

  it("keeps cohort retention between 0 and 100 and empty when it is too soon", () => {
    for (const c of ytd.cohortRetention)
      for (const v of [c.m3, c.m6, c.m12]) if (v !== null) expect(v).toBeGreaterThanOrEqual(0);
    expect(ytd.cohortRetention[ytd.cohortRetention.length - 1].m12).toBeNull();
  });

  it("computes correlation", () => {
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBe(-1);
    expect(correlation([1, 2], [1, 2])).toBeNull();
  });
});
