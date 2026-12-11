// "?" explanations of the analytics cards (where each number comes from and how it is
// calculated). The texts live in src/locales/<lang>/analytics.ts under `info`; they describe
// src/lib/analytics/people.ts, src/lib/analytics-model.ts and public.analytics_people.

export const ANALYTICS_INFO_IDS = [
  "qGrowing",
  "qLeaving",
  "qWhy",
  "qCost",
  "qClimate",
  "alerts",
  "goals",
  "insights",
  "kpiPayroll",
  "kpiHires",
  "kpiExits",
  "kpiTurnover",
  "kpiNet",
  "kpiTenure",
  "kpiToExit",
  "kpiOnb",
  "payrollEvolution",
  "cost",
  "exitsByArea",
  "exitsByTenure",
  "tenureByArea",
  "cumulative",
  "early",
  "turnoverByCountry",
  "exitTypes",
  "exitReasons",
  "hiresByYear",
  "growthByArea",
  "cohorts",
  "compArea",
  "compCountry",
  "compAge",
  "compGender",
  "compModality",
  "compTenure",
  "anniversaries",
  "onbInProgress",
  "onbStarted",
  "onbCompleted",
  "onbRate",
  "funnel",
  "climateTurnover",
  "climateParticipation",
  "climateResponses",
  "climateFav",
  "climateEnps",
  "favByArea",
  "favByDimension",
  "heatmap",
] as const;
export type AnalyticsInfoId = (typeof ANALYTICS_INFO_IDS)[number];

export const infoKey = (id: AnalyticsInfoId) => `analytics.info.${id}`;

/** KPIs whose changes are percentages (`pctChange` in people.ts: 0 when the base is 0). */
const PCT_CHANGE_KPIS = new Set(["payroll", "hires", "exits", "tenure", "toExit"]);

/**
 * Explanation keys of a period KPI: its own text plus how its two changes are computed. The
 * headcount and tenure compare points in time (one month / one year before the last day); the
 * rest compare the previous period of the same length and the same dates a year earlier.
 * Turnover and onboarding change in percentage points and the net change in people (plain
 * differences), so only the percentage ones carry the "base 0 shows 0" note.
 */
export function kpiInfoKeys(key: string): string[] {
  const id = `kpi${key.charAt(0).toUpperCase()}${key.slice(1)}` as AnalyticsInfoId;
  const delta =
    key === "payroll" || key === "tenure"
      ? "analytics.info.deltaPoint"
      : "analytics.info.deltaPeriod";
  return [infoKey(id), delta, ...(PCT_CHANGE_KPIS.has(key) ? ["analytics.info.deltaZero"] : [])];
}
