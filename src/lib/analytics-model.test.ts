import { describe, expect, it } from "vitest";
import { DEFAULT_ANALYTICS_GOALS } from "@/lib/surveys/types";
import {
  DEFAULT_GOALS,
  buildAlerts,
  climateSummaryOf,
  correlation,
  goalStatus,
  goalsDraftOf,
  goalsFromServer,
  goalsLoad,
  goalsToServer,
  parseGoalsDraft,
  reseedGoalsDraft,
  turnoverCost,
} from "@/lib/analytics-model";
// The figures now come from public.analytics_people; these tests keep covering the definitions
// through the reference model, and analytics-parity.db.test.ts proves the server matches it.
import { referenceAnalyticsModel as analyticsModel } from "@/lib/analytics/reference-model";
import { translate } from "@/lib/i18n";
import { activeOn, buildPayrollModel } from "@/lib/people/model";
import { demoRoster } from "@/lib/people/test-fixtures";
import { demoEmployees, demoExits } from "@/lib/demo-roster";

const TODAY = "2026-10-30";
const model = buildPayrollModel(demoRoster(TODAY), TODAY);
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
    const sales = analyticsModel(model.all, {
      from: "2026-01-01",
      to: TODAY,
      area: "Ventas",
      today: TODAY,
    });
    const expected = model.all.filter((p) => p.dept === "Ventas" && activeOn(p, TODAY)).length;
    expect(kpi("payroll", sales).value).toBe(String(expected));
    expect(sales.byArea.map((a) => a.name)).toEqual(["Ventas"]);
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

describe("first-month survey stage (B5)", () => {
  const filters = { from: "2026-01-01", to: TODAY, area: "all", today: TODAY };
  const label = "analytics.funnel.firstMonthSurvey";
  const stageOf = (a: ReturnType<typeof analyticsModel>) =>
    a.onbFunnel.find((s) => s.name === translate(label));
  it("is omitted when the real participation is unknown", () => {
    expect(stageOf(analyticsModel(model.all, filters))).toBeUndefined();
    expect(
      stageOf(analyticsModel(model.all, { ...filters, firstMonthSurveyRate: null })),
    ).toBeUndefined();
  });
  it("uses the real participation rate instead of a fixed 85 %", () => {
    const full = analyticsModel(model.all, { ...filters, firstMonthSurveyRate: 1 });
    const half = analyticsModel(model.all, { ...filters, firstMonthSurveyRate: 0.5 });
    const base = stageOf(full)!.value;
    expect(base).toBeGreaterThan(0);
    expect(stageOf(half)!.value).toBe(Math.round(base * 0.5));
    expect(stageOf(analyticsModel(model.all, { ...filters, firstMonthSurveyRate: 7 }))!.value).toBe(
      base,
    );
  });
});

describe("climate from the server (B5)", () => {
  const goals = {
    favorabilityTarget: 80,
    enpsTarget: 10,
    turnoverTarget: 15,
    earlyExitTarget: 30,
    onboardingTarget: 85,
    costPerExit: 9000,
  };
  it("has no summary without a closed campaign or without surveys:view", () => {
    expect(climateSummaryOf(undefined)).toBeNull();
    expect(climateSummaryOf({ status: "none" })).toBeNull();
    expect(climateSummaryOf({ status: "forbidden_surveys" })).toBeNull();
  });
  it("maps the campaign and its visible departments", () => {
    const s = climateSummaryOf({
      status: "ok",
      campaign: { id: "c1", name: "Clima 2026", closedAt: "2026-10-01T00:00:00Z" },
      summary: {
        responses: 20,
        favorability: 64,
        enps: -5,
        dimensions: [],
        departments: [{ key: "d1", label: "Ventas", responses: 8, fav: 55, dims: {} }],
        hiddenGroups: 1,
      },
    });
    expect(s).toEqual({
      name: "Clima 2026",
      fav: 64,
      enps: -5,
      areas: [{ name: "Ventas", fav: 55 }],
    });
  });
  it("takes every goal and the cost per exit from the organization (OPS-12)", () => {
    const expected = { turnover: 15, early: 30, fav: 80, enps: 10, onb: 85, costPerExit: 9000 };
    expect(goalsLoad({ data: goals, isError: false })).toEqual({
      status: "ready",
      goals: expected,
    });
  });
  it("never falls back to the suggested values while loading or after a failed load", () => {
    expect(goalsLoad({ data: undefined, isError: false })).toEqual({ status: "loading" });
    expect(goalsLoad({ data: undefined, isError: true })).toEqual({ status: "error" });
    // A failed refetch keeps the goals that already loaded.
    expect(goalsLoad({ data: goals, isError: true }).status).toBe("ready");
  });
  it("round-trips the goals to the server shape", () => {
    expect(goalsToServer(goalsFromServer(goals))).toEqual(goals);
    expect(goalsToServer(DEFAULT_GOALS)).toEqual(DEFAULT_ANALYTICS_GOALS);
  });
  it("keeps the suggested values the app used before OPS-12", () => {
    expect(DEFAULT_GOALS).toEqual({
      turnover: 12,
      early: 25,
      fav: 70,
      enps: 20,
      onb: 90,
      costPerExit: 6000,
    });
  });
});

describe("goals dialog draft (OPS-12)", () => {
  const draft = goalsDraftOf(DEFAULT_GOALS);
  it("follows new stored goals while the draft is untouched", () => {
    const stored = { ...DEFAULT_GOALS, turnover: 15, costPerExit: 8500 };
    expect(reseedGoalsDraft(draft, DEFAULT_GOALS, stored)).toEqual({
      draft: goalsDraftOf(stored),
      seed: stored,
    });
  });
  it("keeps what the person typed when the stored goals change", () => {
    const typed = { ...draft, turnover: "9" };
    const stored = { ...DEFAULT_GOALS, costPerExit: 8500 };
    expect(reseedGoalsDraft(typed, DEFAULT_GOALS, stored)).toEqual({
      draft: typed,
      seed: DEFAULT_GOALS,
    });
  });
  it("parses a valid draft, eNPS may be negative", () => {
    expect(parseGoalsDraft(draft)).toEqual(DEFAULT_GOALS);
    expect(parseGoalsDraft({ ...draft, enps: "-15", costPerExit: " 12000 " })).toEqual({
      ...DEFAULT_GOALS,
      enps: -15,
      costPerExit: 12000,
    });
  });
  it("rejects empty, decimal and non-numeric values", () => {
    expect(parseGoalsDraft({ ...draft, turnover: "" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, early: "12.5" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, onb: "abc" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, costPerExit: "1e4" })).toBeNull();
  });
  it("rejects values out of the database range", () => {
    expect(parseGoalsDraft({ ...draft, turnover: "101" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, fav: "-1" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, enps: "-101" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, costPerExit: "-1" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, costPerExit: "10000001" })).toBeNull();
    expect(parseGoalsDraft({ ...draft, onb: "100", costPerExit: "10000000" })).not.toBeNull();
  });
});
