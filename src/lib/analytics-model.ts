// Goals, turnover cost, alerts and climate helpers over the analytics model. The people figures
// themselves come from the server (public.analytics_people, built by src/lib/analytics/people.ts).
import { translate } from "@/lib/i18n";
import {
  DEFAULT_ANALYTICS_GOALS,
  type AnalyticsClimate,
  type AnalyticsGoals,
} from "@/lib/surveys/types";
import type { AnalyticsModel } from "@/lib/analytics/people";

export type { Direction, Kpi, KpiKey } from "@/lib/analytics/people";

// ---------- Goals, cost and alerts ----------
export type Goals = {
  /** Maximum annualized turnover (%). */ turnover: number;
  /** Maximum exits before 6 months, as % of exits. */ early: number;
  /** Minimum climate favorability (%). */ fav: number;
  /** Minimum eNPS. */ enps: number;
  /** Minimum onboarding completion (%). */ onb: number;
  /** Estimated cost of replacing a person (USD). */ costPerExit: number;
};
/** Server goals (`analytics_goals`) in the shape the model uses. */
export function goalsFromServer(g: AnalyticsGoals): Goals {
  return {
    turnover: g.turnoverTarget,
    early: g.earlyExitTarget,
    fav: g.favorabilityTarget,
    enps: g.enpsTarget,
    onb: g.onboardingTarget,
    costPerExit: g.costPerExit,
  };
}

/** Goals of the model in the shape `setAnalyticsGoalsFn` takes. */
export function goalsToServer(g: Goals): AnalyticsGoals {
  return {
    favorabilityTarget: g.fav,
    enpsTarget: g.enps,
    turnoverTarget: g.turnover,
    earlyExitTarget: g.early,
    onboardingTarget: g.onb,
    costPerExit: g.costPerExit,
  };
}

/** The suggested values: what an organization without stored goals sees. */
export const DEFAULT_GOALS: Goals = goalsFromServer(DEFAULT_ANALYTICS_GOALS);

/** Editable range of each goal (same as `set_analytics_goals`, the database is the authority). */
export const GOAL_RANGES: Record<keyof Goals, { min: number; max: number }> = {
  turnover: { min: 0, max: 100 },
  early: { min: 0, max: 100 },
  fav: { min: 0, max: 100 },
  enps: { min: -100, max: 100 },
  onb: { min: 0, max: 100 },
  costPerExit: { min: 0, max: 10_000_000 },
};

export type GoalsDraft = Record<keyof Goals, string>;

export const goalsDraftOf = (g: Goals): GoalsDraft =>
  Object.fromEntries(Object.entries(g).map(([k, v]) => [k, String(v)])) as GoalsDraft;

/**
 * The goals dialog draft as numbers, or null when a field is empty, not a whole number or out of
 * its range (the Save button stays off).
 */
export function parseGoalsDraft(draft: GoalsDraft): Goals | null {
  const out = {} as Goals;
  for (const key of Object.keys(GOAL_RANGES) as (keyof Goals)[]) {
    const raw = (draft[key] ?? "").trim();
    if (!/^-?\d+$/.test(raw)) return null;
    const n = Number(raw);
    const { min, max } = GOAL_RANGES[key];
    if (!Number.isSafeInteger(n) || n < min || n > max) return null;
    out[key] = n;
  }
  return out;
}

export type ClimateSummary = {
  name: string;
  fav: number;
  enps: number | null;
  areas: { name: string; fav: number | null }[];
} | null;
type Model = AnalyticsModel;

/** Status of each goal with the current value. */
export function goalStatus(m: Model, climate: ClimateSummary, g: Goals) {
  const s = m.summary;
  const rows = [
    {
      key: "turnover",
      label: translate("analytics.goals.turnover"),
      value: s.turnover,
      target: g.turnover,
      unit: "%",
      ok: s.turnover <= g.turnover,
      rule: `≤ ${g.turnover}%`,
    },
    {
      key: "early",
      label: translate("analytics.goals.early"),
      value: s.earlyShare,
      target: g.early,
      unit: "%",
      ok: s.earlyShare <= g.early,
      rule: translate("analytics.goals.earlyRule", { value: g.early }),
    },
    {
      key: "onb",
      label: translate("analytics.goals.onb"),
      value: s.onbRate,
      target: g.onb,
      unit: "%",
      ok: s.onbRate >= g.onb,
      rule: `≥ ${g.onb}%`,
    },
  ];
  if (climate) {
    rows.push({
      key: "fav",
      label: translate("analytics.goals.fav"),
      value: climate.fav,
      target: g.fav,
      unit: "%",
      ok: climate.fav >= g.fav,
      rule: `≥ ${g.fav}%`,
    });
    if (climate.enps !== null)
      rows.push({
        key: "enps",
        label: translate("analytics.goals.enps"),
        value: climate.enps,
        target: g.enps,
        unit: "",
        ok: climate.enps >= g.enps,
        rule: `≥ ${g.enps > 0 ? "+" : ""}${g.enps}`,
      });
  }
  return rows;
}

/** Estimated cost of the period's exits (exits × replacement cost). */
export function turnoverCost(m: Model, g: Goals) {
  return {
    total: m.summary.exits * g.costPerExit,
    voluntary: m.summary.voluntaryExits * g.costPerExit,
    early: m.summary.earlyExits * g.costPerExit,
  };
}

/** Pearson correlation between two series (null if there is not enough data to compute it). */
export function correlation(xs: number[], ys: number[]) {
  const n = xs.length;
  if (n < 4) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / n,
    my = ys.reduce((s, v) => s + v, 0) / n;
  const cov = xs.reduce((s, v, i) => s + (v - mx) * (ys[i] - my), 0);
  const sx = Math.sqrt(xs.reduce((s, v) => s + (v - mx) ** 2, 0)),
    sy = Math.sqrt(ys.reduce((s, v) => s + (v - my) ** 2, 0));
  return sx && sy ? Math.round((cov / (sx * sy)) * 100) / 100 : null;
}

/**
 * Maps the server climate block (`getAnalyticsClimateFn`) to the summary the goals, alerts and
 * climate-vs-turnover use. Groups hidden by the minimum of 5 never reach the client.
 */
export function climateSummaryOf(climate: AnalyticsClimate | undefined): ClimateSummary {
  if (!climate || climate.status !== "ok") return null;
  return {
    name: climate.campaign.name,
    fav: climate.summary.favorability,
    enps: climate.summary.enps,
    areas: climate.summary.departments.map((d) => ({ name: d.label, fav: d.fav })),
  };
}

/**
 * State of the organization's goals (`getAnalyticsGoalsFn`). While they load or after a failed
 * first load there are no goals to show or edit: the suggested values are never presented as the
 * company's, and the dialog never opens over them (saving would overwrite all six).
 */
export type GoalsLoad =
  | { status: "ready"; goals: Goals }
  | { status: "loading" }
  | { status: "error" };

export function goalsLoad(q: { data?: AnalyticsGoals; isError: boolean }): GoalsLoad {
  // A failed refetch keeps the last goals that loaded.
  if (q.data) return { status: "ready", goals: goalsFromServer(q.data) };
  return q.isError ? { status: "error" } : { status: "loading" };
}

/**
 * The goals dialog draft when the stored goals change while it is open (a refetch, a save from
 * another tab): an untouched draft follows the new values, an edited one is kept.
 */
export function reseedGoalsDraft(
  draft: GoalsDraft,
  seed: Goals,
  goals: Goals,
): { draft: GoalsDraft; seed: Goals } {
  const pristine = (Object.keys(draft) as (keyof Goals)[]).every(
    (k) => draft[k] === String(seed[k]),
  );
  return pristine ? { draft: goalsDraftOf(goals), seed: goals } : { draft, seed };
}

/** Climate vs. turnover by area: favorability from the latest survey and turnover over the last 12 months. */
export function climateVsTurnover(m: Model, climate: ClimateSummary) {
  if (!climate) return { points: [], r: null };
  const points = climate.areas
    .filter((a) => a.fav !== null)
    .map((a) => ({
      area: a.name,
      fav: a.fav as number,
      turnover: m.turnover12ByArea.find((t) => t.name === a.name)?.value ?? 0,
    }));
  return {
    points,
    r: correlation(
      points.map((p) => p.fav),
      points.map((p) => p.turnover),
    ),
  };
}

export type Alert = { level: "high" | "medium"; text: string };
/** Alerts: what falls outside expectations and deserves attention. */
export function buildAlerts(m: Model, climate: ClimateSummary, g: Goals): Alert[] {
  const alerts: Alert[] = [];
  const s = m.summary;
  if (s.turnover > g.turnover)
    alerts.push({
      level: s.turnover > g.turnover * 1.5 ? "high" : "medium",
      text: translate("analytics.alerts.turnover", { value: s.turnover, goal: g.turnover }),
    });
  for (const a of m.turnover12ByArea) {
    if (m.turnover12 > 0 && a.exits >= 3 && a.value >= m.turnover12 * 2) {
      alerts.push({
        level: "high",
        text: translate("analytics.alerts.areaTurnover", {
          area: a.name,
          ratio: new Intl.NumberFormat(translate("analytics.locale"), {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
            useGrouping: false,
          }).format(a.value / m.turnover12),
          value: a.value,
          avg: m.turnover12,
        }),
      });
    }
  }
  if (s.exits >= 3 && s.earlyShare > g.early)
    alerts.push({
      level: "medium",
      text: translate("analytics.alerts.early", { pct: s.earlyShare, goal: g.early }),
    });
  if (climate) {
    for (const a of climate.areas)
      if (a.fav !== null && a.fav < 60)
        alerts.push({
          level: a.fav < 50 ? "high" : "medium",
          text: translate("analytics.alerts.areaClimate", {
            area: a.name,
            fav: a.fav,
            survey: climate.name,
          }),
        });
    if (climate.enps !== null && climate.enps < g.enps)
      alerts.push({
        level: climate.enps < 0 ? "high" : "medium",
        text: translate("analytics.alerts.enps", {
          value: `${climate.enps > 0 ? "+" : ""}${climate.enps}`,
          goal: `${g.enps > 0 ? "+" : ""}${g.enps}`,
        }),
      });
  }
  if (s.hires >= 3 && s.onbRate < g.onb)
    alerts.push({
      level: "medium",
      text: translate("analytics.alerts.onb", { pct: s.onbRate, goal: g.onb }),
    });
  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}
