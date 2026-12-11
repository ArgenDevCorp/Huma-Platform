// People analytics: builds what the analytics page renders from the raw figures that
// `public.analytics_people` computes in the database (counts and day sums for the period and
// area). Only ratios, rounding, sorting and translated labels happen here; no roster rows reach
// the browser. The definitions are the same as the previous client-side model (kept as a
// test-only reference in ./reference-model.ts):
//   - population: roster without upcoming hires, optionally one area (department name);
//   - active on D: joined on or before D and no exit, or an exit after D;
//   - exits only count once their date is on or before the organization's today;
//   - annualized turnover for [a, b] = exits / average headcount (mean of the headcount on a and
//     on b, or 1 when it is 0) * 365 / days in [a, b] * 100.
import { translate } from "@/lib/i18n";
import { formatDecimal } from "./format";
import { MODALITY_LABEL } from "@/lib/people/mapping";
import type { WorkModality } from "@/lib/people/types";

export type Direction = "higherGood" | "lowerGood" | "neutral";
export type KpiKey =
  | "payroll"
  | "hires"
  | "exits"
  | "turnover"
  | "net"
  | "tenure"
  | "toExit"
  | "onb";
export type Kpi = {
  key: KpiKey;
  label: string;
  value: string;
  unit?: string;
  monthly: number;
  yearly: number;
  dir: Direction;
};

type TenureBucket = "m0to3" | "m3to6" | "m6to12" | "y1to2" | "y2plus";
type GenderGroup = "women" | "men" | "nonBinary" | "notReported";
/** [hires, exits, sum of days from joining to exit, hires with 30+ days, exits before 182 days] */
type RangeStats = [number, number, number, number, number];

/** JSON returned by `public.analytics_people` (dates as YYYY-MM-DD). */
export type AnalyticsPeopleRaw = {
  today: string;
  from: string;
  to: string;
  rosterCount: number;
  /** Headcount (active people) by date. */
  hc: Record<string, number>;
  /** Stats by range, keyed `${from}_${to}`. */
  ranges: Record<string, RangeStats>;
  /** [sum of tenure days, active people] by date. */
  tenure: Record<string, [number, number]>;
  /** [sum of days to exit, exits] over every exit up to today. */
  allExits: [number, number];
  areas: {
    name: string;
    hcFrom: number;
    hcTo: number;
    hcYearAgo: number;
    exits: number;
    exits12: number;
  }[];
  countries: { name: string; hcFrom: number; hcTo: number; exits: number }[];
  periodExits: {
    byArea: Record<string, number>;
    byTenure: Partial<Record<TenureBucket, number>>;
    early90: number;
    voluntary: number;
    involuntary: number;
    /** Sorted by count, ties in roster order. */
    reasons: [string, number][];
  };
  /** Hires of the period with at least 3, 5, 7, 30 and 35 days since joining. */
  funnel: [number, number, number, number, number];
  /** Oldest first: quarters of joining with people still there 3, 6 and 12 months later. */
  cohorts: { start: string; end: string; hires: number; stayed: [number, number, number] }[];
  /** Composition of the people active on `to`, sorted by count with ties in roster order. */
  composition: {
    gender: [GenderGroup, number][];
    modality: [WorkModality, number][];
    /** [area, people, sum of tenure days] */
    area: [string, number, number][];
    /** null: no country. */
    country: [string | null, number][];
    age: Partial<Record<string, number>>;
    tenure: Partial<Record<TenureBucket, number>>;
    /** Birthdays by month (1 to 12). */
    birthMonth: Partial<Record<string, number>>;
  };
  anniversaries: { name: string; area: string; years: number; when: string }[];
};

export type AnalyticsPeopleOptions = {
  /** Area filter as sent to the server (`"all"` or a department name). */
  area: string;
  /**
   * Real participation (0 to 1) of the continuous first-month survey campaign, or null when it
   * is unknown (no campaign, fewer than 5 answers or no `surveys:view`): the stage is omitted.
   */
  firstMonthSurveyRate?: number | null;
};

const DAY = 86400000;
const MONTH_KEYS = [
  "analytics.months.short.jan",
  "analytics.months.short.feb",
  "analytics.months.short.mar",
  "analytics.months.short.apr",
  "analytics.months.short.may",
  "analytics.months.short.jun",
  "analytics.months.short.jul",
  "analytics.months.short.aug",
  "analytics.months.short.sep",
  "analytics.months.short.oct",
  "analytics.months.short.nov",
  "analytics.months.short.dec",
] as const;
const days = (a: string, b: string) =>
  Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / DAY));
/** Same overflow semantics as `private.analytics_shift` (JavaScript Date arithmetic). */
export const shift = (date: string, { y = 0, m = 0, d = 0 }) => {
  const x = new Date(`${date}T12:00:00Z`);
  x.setUTCFullYear(x.getUTCFullYear() + y, x.getUTCMonth() + m, x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};
const r1 = (n: number) => Math.round(n * 10) / 10;
/** r1 as text in the reader's language (1,4 in Spanish, 1.4 in English). */
const f1 = (n: number) => formatDecimal(r1(n), translate("analytics.locale"));
const pctChange = (now: number, before: number) =>
  before ? r1(((now - before) / before) * 100) : 0;
const TENURE_BUCKETS: TenureBucket[] = ["m0to3", "m3to6", "m6to12", "y1to2", "y2plus"];
const tenureLabel = (b: TenureBucket) => translate(`analytics.tenureBuckets.${b}`);
const GENDER_LABEL_KEYS: Record<GenderGroup, string> = {
  women: "analytics.gender.women",
  men: "analytics.gender.men",
  nonBinary: "analytics.gender.nonBinary",
  notReported: "analytics.gender.notReported",
};

/** Throws if the payload lacks a figure the page needs (server and client out of step). */
function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`analytics: missing ${what}`);
  return value;
}

export function buildAnalyticsModel(raw: AnalyticsPeopleRaw, o: AnalyticsPeopleOptions) {
  const MONTHS = MONTH_KEYS.map((k) => translate(k));
  const fmtDay = (iso: string) =>
    `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].toLowerCase()}`;
  const { today, from } = raw;
  const to = raw.to;

  const headcount = (date: string) => need(raw.hc[date], `hc ${date}`);
  const range = (a: string, b: string) => need(raw.ranges[`${a}_${b}`], `range ${a}_${b}`);
  const hiresIn = (a: string, b: string) => range(a, b)[0];
  const exitsIn = (a: string, b: string) => range(a, b)[1];
  const turnoverOf = (exits: number, hcA: number, hcB: number, a: string, b: string) =>
    (exits / ((hcA + hcB) / 2 || 1)) * (365 / Math.max(1, days(a, b) + 1)) * 100;
  const turnover = (a: string, b: string) =>
    turnoverOf(exitsIn(a, b), headcount(a), headcount(b), a, b);

  const span = Math.max(1, days(from, to) + 1);
  const prevTo = shift(from, { d: -1 });
  const prevFrom = shift(prevTo, { d: -(span - 1) });
  const lyFrom = shift(from, { y: -1 });
  const lyTo = shift(to, { y: -1 });

  const activeNow = headcount(to);
  const hires = hiresIn(from, to);
  const exits = exitsIn(from, to);
  const avgTenure = (at: string) => {
    const [sum, n] = need(raw.tenure[at], `tenure ${at}`);
    return n ? sum / 365.25 / n : 0;
  };
  const avgToExit = ([, n, sum]: readonly number[]) => (n ? sum / 365.25 / n : 0);
  const avgToExitAll = () => (raw.allExits[1] ? raw.allExits[0] / 365.25 / raw.allExits[1] : 0);
  const onbRate = (r: RangeStats) => (r[0] ? (r[3] / r[0]) * 100 : 0);

  const period = range(from, to);
  const prev = range(prevFrom, prevTo);
  const ly = range(lyFrom, lyTo);
  const prevHires = prev[0];
  const lyHires = ly[0];
  const prevExits = prev[1];
  const lyExits = ly[1];

  const kpis: Kpi[] = [
    {
      key: "payroll",
      label: translate("analytics.kpis.payroll"),
      value: String(activeNow),
      unit: translate("analytics.kpis.unitPeople"),
      monthly: pctChange(activeNow, headcount(shift(to, { m: -1 }))),
      yearly: pctChange(activeNow, headcount(shift(to, { y: -1 }))),
      dir: "higherGood",
    },
    {
      key: "hires",
      label: translate("analytics.kpis.hires"),
      value: String(hires),
      unit: translate("analytics.kpis.unitPeriod"),
      monthly: pctChange(hires, prevHires),
      yearly: pctChange(hires, lyHires),
      dir: "higherGood",
    },
    {
      key: "exits",
      label: translate("analytics.kpis.exits"),
      value: String(exits),
      unit: translate("analytics.kpis.unitPeriod"),
      monthly: pctChange(exits, prevExits),
      yearly: pctChange(exits, lyExits),
      dir: "lowerGood",
    },
    {
      key: "turnover",
      label: translate("analytics.kpis.turnover"),
      value: `${f1(turnover(from, to))}%`,
      unit: translate("analytics.kpis.unitAnnualized"),
      monthly: r1(turnover(from, to) - turnover(prevFrom, prevTo)),
      yearly: r1(turnover(from, to) - turnover(lyFrom, lyTo)),
      dir: "lowerGood",
    },
    {
      key: "net",
      label: translate("analytics.kpis.net"),
      value: `${hires - exits >= 0 ? "+" : ""}${hires - exits}`,
      unit: translate("analytics.kpis.unitPeople"),
      monthly: hires - exits - (prevHires - prevExits),
      yearly: hires - exits - (lyHires - lyExits),
      dir: "higherGood",
    },
    {
      key: "tenure",
      label: translate("analytics.kpis.tenure"),
      value: translate("analytics.kpis.years", { value: f1(avgTenure(to)) }),
      monthly: pctChange(avgTenure(to), avgTenure(shift(to, { m: -1 }))),
      yearly: pctChange(avgTenure(to), avgTenure(shift(to, { y: -1 }))),
      dir: "higherGood",
    },
    {
      key: "toExit",
      label: translate("analytics.kpis.toExit"),
      value: translate("analytics.kpis.years", {
        value: f1(exits ? avgToExit(period) : avgToExitAll()),
      }),
      monthly: pctChange(avgToExit(period), avgToExit(prev)),
      yearly: pctChange(avgToExit(period), avgToExit(ly)),
      dir: "higherGood",
    },
    {
      key: "onb",
      label: translate("analytics.kpis.onb"),
      value: `${Math.round(onbRate(period))}%`,
      monthly: r1(onbRate(period) - onbRate(prev)),
      yearly: r1(onbRate(period) - onbRate(ly)),
      dir: "higherGood",
    },
  ];

  // Monthly evolution for the year of "to", with the previous year for comparison.
  const year = Number(to.slice(0, 4));
  const monthRange = (y: number, m: number) =>
    [
      `${y}-${String(m + 1).padStart(2, "0")}-01`,
      shift(`${y}-${String(m + 1).padStart(2, "0")}-01`, { m: 1, d: -1 }),
    ] as const;
  const monthly = MONTHS.map((month, m) => {
    const [a, b] = monthRange(year, m);
    const [pa, pb] = monthRange(year - 1, m);
    const future = a > today;
    const ex = future ? 0 : exitsIn(a, b);
    const hc = future ? 0 : headcount(b > today ? today : b);
    return {
      month,
      hires: future ? 0 : hiresIn(a, b),
      exits: ex,
      hiresPrev: hiresIn(pa, pb),
      exitsPrev: exitsIn(pa, pb),
      payroll: hc,
      turnover: hc ? r1((ex / hc) * 100) : 0,
    };
  });
  const monthsElapsed = MONTHS.filter((_, m) => monthRange(year, m)[0] <= today);

  const areaRows = raw.areas;
  const areas = areaRows.map((a) => a.name);
  const yearBack = shift(to, { y: -1 });
  const rateOfArea = (a: (typeof areaRows)[number]) =>
    r1(turnoverOf(a.exits, a.hcFrom, a.hcTo, from, to));

  const exitsByAreaDetail = areaRows
    .map((a) => ({ area: a.name, exits: raw.periodExits.byArea[a.name] ?? 0, rate: rateOfArea(a) }))
    .filter((x) => x.exits > 0)
    .sort((a, b) => b.exits - a.exits);
  const exitsByTenure = TENURE_BUCKETS.map((b) => ({
    range: tenureLabel(b),
    value: raw.periodExits.byTenure[b] ?? 0,
  }));
  const tenureByArea = areas
    .map((area) => {
      const row = raw.composition.area.find(([name]) => name === area);
      return { area, years: row && row[1] ? r1(row[2] / 365.25 / row[1]) : 0 };
    })
    .filter((x) => x.years > 0)
    .sort((a, b) => b.years - a.years);

  const cumulative = (y: number, m: number) => {
    const start = `${y}-01-01`;
    const end = monthRange(y, m)[1];
    return r1((exitsIn(start, end) / ((headcount(start) + headcount(end)) / 2 || 1)) * 100);
  };
  const cumulativeTurnover = monthsElapsed.map((month, m) => ({
    month,
    current: cumulative(year, m),
    prev: cumulative(year - 1, m),
  }));
  const earlyTurnover = monthsElapsed.map((month, m) => {
    const [a, b] = monthRange(year, m);
    const [, ex, , , early] = range(a, b);
    return { month, exits: early, rate: ex ? Math.round((early / ex) * 100) : 0 };
  });
  const turnoverByArea = areaRows
    .map((a) => ({ name: a.name, value: rateOfArea(a) }))
    .sort((a, b) => b.value - a.value);
  const turnoverByCountry = raw.countries
    .map((c) => ({ name: c.name, value: r1(turnoverOf(c.exits, c.hcFrom, c.hcTo, from, to)) }))
    .sort((a, b) => b.value - a.value);
  const exitTypes = [
    { name: translate("analytics.exitTypes.voluntary"), value: raw.periodExits.voluntary },
    { name: translate("analytics.exitTypes.involuntary"), value: raw.periodExits.involuntary },
  ];
  const exitReasons = raw.periodExits.reasons.slice(0, 6).map(([name, value]) => ({ name, value }));
  const hiresByYear = [4, 3, 2, 1, 0].map((k) => {
    const y = year - k;
    return { year: String(y), value: hiresIn(`${y}-01-01`, `${y}-12-31`) };
  });

  const c = raw.composition;
  const byGender = c.gender.map(([group, value]) => ({
    name: translate(GENDER_LABEL_KEYS[group]),
    value,
  }));
  const byModality = c.modality.map(([m, value]) => ({ name: MODALITY_LABEL[m] as string, value }));
  const byArea = c.area.map(([name, value]) => ({ name, value }));
  const byCountry = [
    ...c.country.slice(0, 5).map(([name, value]) => ({
      name: name ?? translate("analytics.country.noData"),
      value,
    })),
    ...(c.country.length > 5
      ? [
          {
            name: translate("analytics.country.others"),
            value: c.country.slice(5).reduce((s, [, v]) => s + v, 0),
          },
        ]
      : []),
  ];
  const byAge = ["18-25", "26-35", "36-45", "46+"].map((name) => ({
    name,
    value: c.age[name] ?? 0,
  }));
  const byTenureBuckets = TENURE_BUCKETS.map((b) => ({
    name: tenureLabel(b),
    value: c.tenure[b] ?? 0,
  }));
  const birthdaysByMonth = MONTHS.map((m, i) => ({ m, v: c.birthMonth[String(i + 1)] ?? 0 }));
  const growthByArea = areaRows
    .map((a) => ({ area: a.name, curr: a.hcTo, prev: a.hcYearAgo }))
    .filter((a) => a.curr || a.prev)
    .sort((a, b) => b.curr - a.curr);

  const upcomingAnniversaries = raw.anniversaries.map((a) => ({
    name: a.name,
    area: a.area,
    years: a.years,
    date: fmtDay(a.when),
    when: a.when,
  }));

  // Onboarding for the period: stages estimated from the days since joining.
  const [d3, d5, d7, d30, d35] = raw.funnel;
  const onbFunnel = [
    { name: translate("analytics.funnel.registered"), value: hires },
    { name: translate("analytics.funnel.welcomeSent"), value: hires },
    { name: translate("analytics.funnel.docsComplete"), value: d3 },
    { name: translate("analytics.funnel.kitSent"), value: d5 },
    { name: translate("analytics.funnel.contractSigned"), value: d7 },
    { name: translate("analytics.funnel.onboardingDone"), value: d30 },
  ];
  const surveyRate = o.firstMonthSurveyRate;
  if (typeof surveyRate === "number" && Number.isFinite(surveyRate))
    onbFunnel.push({
      name: translate("analytics.funnel.firstMonthSurvey"),
      value: Math.round(d35 * Math.min(1, Math.max(0, surveyRate))),
    });
  const onbKpis = [
    { label: translate("analytics.onbKpis.inOnboarding"), value: String(hires - d30) },
    { label: translate("analytics.onbKpis.started"), value: String(hires) },
    { label: translate("analytics.onbKpis.completed"), value: String(period[3]) },
    {
      label: translate("analytics.onbKpis.completionRate"),
      value: `${Math.round(onbRate(period))}%`,
    },
  ];

  // Insights from the period's data
  const insights: string[] = [];
  const topExitArea = exitsByAreaDetail[0];
  if (topExitArea && exits)
    insights.push(
      translate("analytics.insights.topExitArea", {
        area: topExitArea.area,
        pct: Math.round((topExitArea.exits / exits) * 100),
        exits: topExitArea.exits,
        total: exits,
      }),
    );
  const earlyCount = raw.periodExits.early90;
  if (earlyCount)
    insights.push(
      translate("analytics.insights.earlyExits", { pct: Math.round((earlyCount / exits) * 100) }),
    );
  const topTurnover = turnoverByArea.find((a) => a.value > 0);
  if (topTurnover)
    insights.push(
      translate("analytics.insights.topTurnover", {
        area: topTurnover.name,
        value: topTurnover.value,
      }),
    );
  const topGrowth = [...growthByArea].sort((a, b) => b.curr - b.prev - (a.curr - a.prev))[0];
  if (topGrowth && topGrowth.curr > topGrowth.prev)
    insights.push(
      translate("analytics.insights.topGrowth", {
        area: topGrowth.area,
        count: topGrowth.curr - topGrowth.prev,
      }),
    );
  if (hires)
    insights.push(translate("analytics.insights.onbRate", { pct: Math.round(onbRate(period)) }));
  const voluntary = exitTypes[0].value;
  if (exits)
    insights.push(
      translate("analytics.insights.voluntary", { pct: Math.round((voluntary / exits) * 100) }),
    );
  if (!insights.length) insights.push(translate("analytics.insights.empty"));

  // Cohort retention: a cell stays empty (null) until that time has passed for the whole cohort.
  const cohortRetention = raw.cohorts
    .map((q) => {
      const at = (months: number, stayed: number) => {
        if (!q.hires || shift(q.end, { m: months }) > today) return null;
        return Math.round((stayed / q.hires) * 100);
      };
      const quarter = Math.floor((Number(q.start.slice(5, 7)) - 1) / 3) + 1;
      return {
        cohort: translate("analytics.cohortLabel", { quarter, year: q.start.slice(2, 4) }),
        hires: q.hires,
        m3: at(3, q.stayed[0]),
        m6: at(6, q.stayed[1]),
        m12: at(12, q.stayed[2]),
      };
    })
    .filter((q) => q.hires > 0);

  // Last-12-months turnover by area (more stable than the period's for comparing areas).
  const turnover12 = r1(turnover(yearBack, to));
  const turnover12ByArea = areaRows
    .map((a) => ({
      name: a.name,
      value: r1(turnoverOf(a.exits12, a.hcYearAgo, a.hcTo, yearBack, to)),
      exits: a.exits12,
      headcount: a.hcTo,
    }))
    .sort((a, b) => b.value - a.value);

  const earlyExits = period[4];
  const voluntaryExits = exitTypes[0].value;

  return {
    kpis,
    monthly,
    exitsByAreaDetail,
    exitsByTenure,
    tenureByArea,
    cumulativeTurnover,
    earlyTurnover,
    turnoverByArea,
    turnoverByCountry,
    exitTypes,
    exitReasons,
    hiresByYear,
    byGender,
    byModality,
    byArea,
    byCountry,
    byAge,
    byTenureBuckets,
    birthdaysByMonth,
    growthByArea,
    upcomingAnniversaries,
    onbKpis,
    onbFunnel,
    smartInsights: insights,
    year,
    areas: [...areas].sort(),
    cohortRetention,
    turnover12,
    turnover12ByArea,
    summary: {
      headcount: activeNow,
      headcountYearAgo: headcount(shift(to, { y: -1 })),
      hires,
      exits,
      net: hires - exits,
      turnover: r1(turnover(from, to)),
      earlyExits,
      voluntaryExits,
      earlyShare: exits ? Math.round((earlyExits / exits) * 100) : 0,
      voluntaryShare: exits ? Math.round((voluntaryExits / exits) * 100) : 0,
      topReason: exitReasons[0] ?? null,
      onbRate: Math.round(onbRate(period)),
    },
  };
}

export type AnalyticsModel = ReturnType<typeof buildAnalyticsModel>;
