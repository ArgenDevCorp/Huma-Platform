// Analytics metrics computed over the same payroll used by Payroll and Home.
// Everything depends on the period (from/to) and the area chosen in the filters.
import { activeOn, type PayrollPerson } from "@/lib/people/model";
import { translate } from "@/lib/i18n";
import type { AnalyticsClimate } from "@/lib/surveys/types";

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
export type AnalyticsFilters = {
  from: string;
  to: string;
  area: string;
  today: string;
  /**
   * Real participation (0 to 1) of the continuous first-month survey campaign, or null when it
   * is unknown (no campaign, fewer than 5 answers or no `surveys:view`): the stage is omitted.
   */
  firstMonthSurveyRate?: number | null;
};

const DAY = 86400000;
// Short month labels, translated each time the model is computed.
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
const shift = (date: string, { y = 0, m = 0, d = 0 }) => {
  const x = new Date(`${date}T12:00:00Z`);
  x.setUTCFullYear(x.getUTCFullYear() + y, x.getUTCMonth() + m, x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const pctChange = (now: number, before: number) =>
  before ? r1(((now - before) / before) * 100) : 0;
const countBy = <T>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return m;
};
const sortedEntries = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
const tenureYears = (p: PayrollPerson, at: string) =>
  days(p.joined, p.exitDate && p.exitDate < at ? p.exitDate : at) / 365.25;
type TenureBucket = "m0to3" | "m3to6" | "m6to12" | "y1to2" | "y2plus";
const tenureBucket = (d: number): TenureBucket =>
  d < 91 ? "m0to3" : d < 182 ? "m3to6" : d < 365 ? "m6to12" : d < 730 ? "y1to2" : "y2plus";
const TENURE_BUCKETS: TenureBucket[] = ["m0to3", "m3to6", "m6to12", "y1to2", "y2plus"];
const TENURE_LABEL_KEYS: Record<TenureBucket, string> = {
  m0to3: "analytics.tenureBuckets.m0to3",
  m3to6: "analytics.tenureBuckets.m3to6",
  m6to12: "analytics.tenureBuckets.m6to12",
  y1to2: "analytics.tenureBuckets.y1to2",
  y2plus: "analytics.tenureBuckets.y2plus",
};
const tenureLabel = (b: TenureBucket) => translate(TENURE_LABEL_KEYS[b]);
type GenderGroup = "women" | "men" | "nonBinary" | "notReported";
const GENDER_LABEL_KEYS: Record<GenderGroup, string> = {
  women: "analytics.gender.women",
  men: "analytics.gender.men",
  nonBinary: "analytics.gender.nonBinary",
  notReported: "analytics.gender.notReported",
};
const NO_COUNTRY = "__noCountry__";
const ageOf = (birthday: string, at: string) =>
  birthday ? Math.floor(days(birthday, at) / 365.25) : NaN;

export function analyticsModel(allPeople: PayrollPerson[], f: AnalyticsFilters) {
  const MONTHS = MONTH_KEYS.map((k) => translate(k));
  const fmtDay = (iso: string) =>
    `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].toLowerCase()}`;
  const people = allPeople.filter(
    (p) => p.lifecycle !== "Próximo ingreso" && (f.area === "all" || p.dept === f.area),
  );
  const to = f.to < f.from ? f.from : f.to;
  const span = Math.max(1, days(f.from, to) + 1);

  const headcount = (date: string, xs = people) => xs.filter((p) => activeOn(p, date)).length;
  const hiresIn = (a: string, b: string, xs = people) =>
    xs.filter((p) => p.joined >= a && p.joined <= b);
  const exitsIn = (a: string, b: string, xs = people) =>
    xs.filter((p) => p.exitDate && p.exitDate >= a && p.exitDate <= b && p.exitDate <= f.today);
  const avgHeadcount = (a: string, b: string, xs = people) =>
    (headcount(a, xs) + headcount(b, xs)) / 2 || 1;
  // Annualized turnover for the period: exits / average headcount, scaled to 12 months.
  const turnover = (a: string, b: string, xs = people) =>
    (exitsIn(a, b, xs).length / avgHeadcount(a, b, xs)) * (365 / Math.max(1, days(a, b) + 1)) * 100;

  // Comparison periods: the previous one of equal length and the same one last year.
  const prevTo = shift(f.from, { d: -1 });
  const prevFrom = shift(prevTo, { d: -(span - 1) });
  const lyFrom = shift(f.from, { y: -1 });
  const lyTo = shift(to, { y: -1 });

  const activeNow = people.filter((p) => activeOn(p, to));
  const hires = hiresIn(f.from, to);
  const exits = exitsIn(f.from, to);
  const avgTenure = (at: string) => {
    const xs = people.filter((p) => activeOn(p, at));
    return xs.length ? xs.reduce((s, p) => s + tenureYears(p, at), 0) / xs.length : 0;
  };
  const avgToExit = (xs: PayrollPerson[]) =>
    xs.length ? xs.reduce((s, p) => s + days(p.joined, p.exitDate) / 365.25, 0) / xs.length : 0;
  const allExits = people.filter((p) => p.exitDate && p.exitDate <= f.today);

  // Onboarding estimated by dates: a hire completes onboarding after 30 days.
  const onbDone = (xs: PayrollPerson[]) => xs.filter((p) => days(p.joined, f.today) >= 30).length;
  const onbRate = (xs: PayrollPerson[]) => (xs.length ? (onbDone(xs) / xs.length) * 100 : 0);
  const prevHires = hiresIn(prevFrom, prevTo);
  const lyHires = hiresIn(lyFrom, lyTo);
  const prevExits = exitsIn(prevFrom, prevTo);
  const lyExits = exitsIn(lyFrom, lyTo);

  const kpis: Kpi[] = [
    {
      key: "payroll",
      label: translate("analytics.kpis.payroll"),
      value: String(activeNow.length),
      unit: translate("analytics.kpis.unitPeople"),
      monthly: pctChange(activeNow.length, headcount(shift(to, { m: -1 }))),
      yearly: pctChange(activeNow.length, headcount(shift(to, { y: -1 }))),
      dir: "higherGood",
    },
    {
      key: "hires",
      label: translate("analytics.kpis.hires"),
      value: String(hires.length),
      unit: translate("analytics.kpis.unitPeriod"),
      monthly: pctChange(hires.length, prevHires.length),
      yearly: pctChange(hires.length, lyHires.length),
      dir: "higherGood",
    },
    {
      key: "exits",
      label: translate("analytics.kpis.exits"),
      value: String(exits.length),
      unit: translate("analytics.kpis.unitPeriod"),
      monthly: pctChange(exits.length, prevExits.length),
      yearly: pctChange(exits.length, lyExits.length),
      dir: "lowerGood",
    },
    {
      key: "turnover",
      label: translate("analytics.kpis.turnover"),
      value: `${r1(turnover(f.from, to))}%`,
      unit: translate("analytics.kpis.unitAnnualized"),
      monthly: r1(turnover(f.from, to) - turnover(prevFrom, prevTo)),
      yearly: r1(turnover(f.from, to) - turnover(lyFrom, lyTo)),
      dir: "lowerGood",
    },
    {
      key: "net",
      label: translate("analytics.kpis.net"),
      value: `${hires.length - exits.length >= 0 ? "+" : ""}${hires.length - exits.length}`,
      unit: translate("analytics.kpis.unitPeople"),
      monthly: hires.length - exits.length - (prevHires.length - prevExits.length),
      yearly: hires.length - exits.length - (lyHires.length - lyExits.length),
      dir: "higherGood",
    },
    {
      key: "tenure",
      label: translate("analytics.kpis.tenure"),
      value: translate("analytics.kpis.years", { value: r1(avgTenure(to)) }),
      monthly: pctChange(avgTenure(to), avgTenure(shift(to, { m: -1 }))),
      yearly: pctChange(avgTenure(to), avgTenure(shift(to, { y: -1 }))),
      dir: "higherGood",
    },
    {
      key: "toExit",
      label: translate("analytics.kpis.toExit"),
      value: translate("analytics.kpis.years", {
        value: r1(avgToExit(exits.length ? exits : allExits)),
      }),
      monthly: pctChange(avgToExit(exits), avgToExit(prevExits)),
      yearly: pctChange(avgToExit(exits), avgToExit(lyExits)),
      dir: "higherGood",
    },
    {
      key: "onb",
      label: translate("analytics.kpis.onb"),
      value: `${Math.round(onbRate(hires))}%`,
      monthly: r1(onbRate(hires) - onbRate(prevHires)),
      yearly: r1(onbRate(hires) - onbRate(lyHires)),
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
    const future = a > f.today;
    const ex = future ? 0 : exitsIn(a, b).length;
    const hc = future ? 0 : headcount(b > f.today ? f.today : b);
    return {
      month,
      hires: future ? 0 : hiresIn(a, b).length,
      exits: ex,
      hiresPrev: hiresIn(pa, pb).length,
      exitsPrev: exitsIn(pa, pb).length,
      payroll: hc,
      turnover: hc ? r1((ex / hc) * 100) : 0,
    };
  });
  const monthsElapsed = MONTHS.filter((_, m) => monthRange(year, m)[0] <= f.today);

  const areas = [...new Set(people.map((p) => p.dept))];
  const countries = [...new Set(people.map((p) => p.country).filter((c) => c && c !== "—"))];
  const rateFor = (xs: PayrollPerson[]) => r1(turnover(f.from, to, xs));

  const exitsByArea = countBy(exits, (p) => p.dept);
  const exitsByAreaDetail = areas
    .map((area) => ({
      area,
      exits: exitsByArea.get(area) ?? 0,
      rate: rateFor(people.filter((p) => p.dept === area)),
    }))
    .filter((x) => x.exits > 0)
    .sort((a, b) => b.exits - a.exits);
  const exitsTenure = countBy(exits, (p) => tenureBucket(days(p.joined, p.exitDate)));
  const exitsByTenure = TENURE_BUCKETS.map((range) => ({
    range: tenureLabel(range),
    value: exitsTenure.get(range) ?? 0,
  }));
  const tenureByArea = areas
    .map((area) => {
      const xs = activeNow.filter((p) => p.dept === area);
      return {
        area,
        years: xs.length ? r1(xs.reduce((s, p) => s + tenureYears(p, to), 0) / xs.length) : 0,
      };
    })
    .filter((x) => x.years > 0)
    .sort((a, b) => b.years - a.years);

  const cumulative = (y: number, m: number) => {
    const start = `${y}-01-01`;
    const end = monthRange(y, m)[1];
    return r1((exitsIn(start, end).length / avgHeadcount(start, end)) * 100);
  };
  const cumulativeTurnover = monthsElapsed.map((month, m) => ({
    month,
    current: cumulative(year, m),
    prev: cumulative(year - 1, m),
  }));
  const earlyTurnover = monthsElapsed.map((month, m) => {
    const [a, b] = monthRange(year, m);
    const ex = exitsIn(a, b);
    const early = ex.filter((p) => days(p.joined, p.exitDate) < 182).length;
    return { month, exits: early, rate: ex.length ? Math.round((early / ex.length) * 100) : 0 };
  });
  const turnoverByArea = areas
    .map((name) => ({ name, value: rateFor(people.filter((p) => p.dept === name)) }))
    .sort((a, b) => b.value - a.value);
  const turnoverByCountry = countries
    .map((name) => ({ name, value: rateFor(people.filter((p) => p.country === name)) }))
    .sort((a, b) => b.value - a.value);
  const exitTypes = [
    {
      name: translate("analytics.exitTypes.voluntary"),
      value: exits.filter((p) => p.exitType === "Renuncia").length,
    },
    {
      name: translate("analytics.exitTypes.involuntary"),
      value: exits.filter((p) => p.exitType === "Desvinculación").length,
    },
  ];
  const exitReasons = sortedEntries(
    countBy(
      exits.filter((p) => p.reason),
      (p) => p.reason,
    ),
  )
    .slice(0, 6)
    .map(([name, value]) => ({ name, value }));
  const hiresByYear = [4, 3, 2, 1, 0].map((k) => {
    const y = year - k;
    return { year: String(y), value: hiresIn(`${y}-01-01`, `${y}-12-31`).length };
  });

  const byGender = sortedEntries(
    countBy(
      activeNow,
      (p): GenderGroup =>
        p.gender === "Mujer"
          ? "women"
          : p.gender === "Hombre"
            ? "men"
            : p.gender
              ? "nonBinary"
              : "notReported",
    ),
  ).map(([group, value]) => ({ name: translate(GENDER_LABEL_KEYS[group as GenderGroup]), value }));
  const byModality = sortedEntries(countBy(activeNow, (p) => p.modality)).map(([name, value]) => ({
    name,
    value,
  }));
  const byArea = sortedEntries(countBy(activeNow, (p) => p.dept)).map(([name, value]) => ({
    name,
    value,
  }));
  const countryEntries = sortedEntries(
    countBy(activeNow, (p) => (p.country && p.country !== "—" ? p.country : NO_COUNTRY)),
  );
  const byCountry = [
    ...countryEntries.slice(0, 5).map(([name, value]) => ({
      name: name === NO_COUNTRY ? translate("analytics.country.noData") : name,
      value,
    })),
    ...(countryEntries.length > 5
      ? [
          {
            name: translate("analytics.country.others"),
            value: countryEntries.slice(5).reduce((s, [, v]) => s + v, 0),
          },
        ]
      : []),
  ];
  const ageBuckets = countBy(
    activeNow.filter((p) => !Number.isNaN(ageOf(p.birthday, to))),
    (p) => {
      const a = ageOf(p.birthday, to);
      return a <= 25 ? "18-25" : a <= 35 ? "26-35" : a <= 45 ? "36-45" : "46+";
    },
  );
  const byAge = ["18-25", "26-35", "36-45", "46+"].map((name) => ({
    name,
    value: ageBuckets.get(name) ?? 0,
  }));
  const tenureNow = countBy(activeNow, (p) => tenureBucket(days(p.joined, to)));
  const byTenureBuckets = TENURE_BUCKETS.map((b) => ({
    name: tenureLabel(b),
    value: tenureNow.get(b) ?? 0,
  }));
  const bdays = countBy(
    activeNow.filter((p) => p.birthday),
    (p) => MONTHS[Number(p.birthday.slice(5, 7)) - 1],
  );
  const birthdaysByMonth = MONTHS.map((m) => ({ m, v: bdays.get(m) ?? 0 }));
  const yearAgo = shift(to, { y: -1 });
  const growthByArea = areas
    .map((area) => ({
      area,
      curr: headcount(
        to,
        people.filter((p) => p.dept === area),
      ),
      prev: headcount(
        yearAgo,
        people.filter((p) => p.dept === area),
      ),
    }))
    .filter((a) => a.curr || a.prev)
    .sort((a, b) => b.curr - a.curr);

  // Upcoming anniversaries (from today, 60 days)
  const upcomingAnniversaries = people
    .filter((p) => activeOn(p, f.today))
    .map((p) => {
      const y = Number(f.today.slice(0, 4));
      let next = `${y}${p.joined.slice(4)}`;
      if (next < f.today) next = `${y + 1}${p.joined.slice(4)}`;
      return {
        name: p.name,
        area: p.dept,
        years: Number(next.slice(0, 4)) - Number(p.joined.slice(0, 4)),
        date: fmtDay(next),
        when: next,
      };
    })
    .filter((a) => a.years > 0 && days(f.today, a.when) <= 60)
    .sort((a, b) => a.when.localeCompare(b.when))
    .slice(0, 4);

  // Onboarding for the period: stages estimated from the days since joining.
  const sinceJoin = (p: PayrollPerson) => days(p.joined, f.today);
  const stage = (min: number) => hires.filter((p) => sinceJoin(p) >= min).length;
  const onbFunnel = [
    { name: translate("analytics.funnel.registered"), value: hires.length },
    { name: translate("analytics.funnel.welcomeSent"), value: stage(0) },
    { name: translate("analytics.funnel.docsComplete"), value: stage(3) },
    { name: translate("analytics.funnel.kitSent"), value: stage(5) },
    { name: translate("analytics.funnel.contractSigned"), value: stage(7) },
    { name: translate("analytics.funnel.onboardingDone"), value: stage(30) },
  ];
  const surveyRate = f.firstMonthSurveyRate;
  if (typeof surveyRate === "number" && Number.isFinite(surveyRate))
    onbFunnel.push({
      name: translate("analytics.funnel.firstMonthSurvey"),
      value: Math.round(stage(35) * Math.min(1, Math.max(0, surveyRate))),
    });
  const inOnb = hires.filter((p) => sinceJoin(p) < 30).length;
  const onbKpis = [
    { label: translate("analytics.onbKpis.inOnboarding"), value: String(inOnb) },
    { label: translate("analytics.onbKpis.started"), value: String(hires.length) },
    { label: translate("analytics.onbKpis.completed"), value: String(onbDone(hires)) },
    {
      label: translate("analytics.onbKpis.completionRate"),
      value: `${Math.round(onbRate(hires))}%`,
    },
  ];

  // Insights from the period's data
  const insights: string[] = [];
  const topExitArea = exitsByAreaDetail[0];
  if (topExitArea && exits.length)
    insights.push(
      translate("analytics.insights.topExitArea", {
        area: topExitArea.area,
        pct: Math.round((topExitArea.exits / exits.length) * 100),
        exits: topExitArea.exits,
        total: exits.length,
      }),
    );
  const earlyCount = exits.filter((p) => days(p.joined, p.exitDate) < 90).length;
  if (earlyCount)
    insights.push(
      translate("analytics.insights.earlyExits", {
        pct: Math.round((earlyCount / exits.length) * 100),
      }),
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
  if (hires.length)
    insights.push(translate("analytics.insights.onbRate", { pct: Math.round(onbRate(hires)) }));
  const voluntary = exitTypes[0].value;
  if (exits.length)
    insights.push(
      translate("analytics.insights.voluntary", {
        pct: Math.round((voluntary / exits.length) * 100),
      }),
    );
  if (!insights.length) insights.push(translate("analytics.insights.empty"));

  // Cohort retention: of those who joined each quarter, what % remains at 3, 6 and 12 months.
  // A cell stays empty (null) if that time has not yet passed for the whole cohort.
  const quarterStart = (iso: string) =>
    `${iso.slice(0, 4)}-${String(Math.floor((Number(iso.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  const lastQ = quarterStart(to);
  const cohortRetention = [7, 6, 5, 4, 3, 2, 1, 0]
    .map((k) => {
      const start = shift(lastQ, { m: -3 * k });
      const end = shift(start, { m: 3, d: -1 });
      const cohort = hiresIn(start, end);
      const at = (months: number) => {
        if (!cohort.length || shift(end, { m: months }) > f.today) return null;
        const stayed = cohort.filter(
          (p) => !p.exitDate || p.exitDate > shift(p.joined, { m: months }),
        ).length;
        return Math.round((stayed / cohort.length) * 100);
      };
      const q = Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1;
      return {
        cohort: translate("analytics.cohortLabel", { quarter: q, year: start.slice(2, 4) }),
        hires: cohort.length,
        m3: at(3),
        m6: at(6),
        m12: at(12),
      };
    })
    .filter((c) => c.hires > 0);

  // Last-12-months turnover by area (more stable than the period's for comparing areas).
  const yearBack = shift(to, { y: -1 });
  const turnover12 = r1(turnover(yearBack, to));
  const turnover12ByArea = areas
    .map((name) => {
      const xs = people.filter((p) => p.dept === name);
      return {
        name,
        value: r1(turnover(yearBack, to, xs)),
        exits: exitsIn(yearBack, to, xs).length,
        headcount: headcount(to, xs),
      };
    })
    .sort((a, b) => b.value - a.value);

  const earlyExits = exits.filter((p) => days(p.joined, p.exitDate) < 182).length;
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
      headcount: activeNow.length,
      headcountYearAgo: headcount(shift(to, { y: -1 })),
      hires: hires.length,
      exits: exits.length,
      net: hires.length - exits.length,
      turnover: r1(turnover(f.from, to)),
      earlyExits,
      voluntaryExits,
      earlyShare: exits.length ? Math.round((earlyExits / exits.length) * 100) : 0,
      voluntaryShare: exits.length ? Math.round((voluntaryExits / exits.length) * 100) : 0,
      topReason: exitReasons[0] ?? null,
      onbRate: Math.round(onbRate(hires)),
    },
  };
}

// ---------- Goals, cost and alerts ----------
export type Goals = {
  /** Maximum annualized turnover (%). */ turnover: number;
  /** Maximum exits before 6 months, as % of exits. */ early: number;
  /** Minimum climate favorability (%). */ fav: number;
  /** Minimum eNPS. */ enps: number;
  /** Minimum onboarding completion (%). */ onb: number;
  /** Estimated cost of replacing a person (USD). */ costPerExit: number;
};
export const DEFAULT_GOALS: Goals = {
  turnover: 12,
  early: 25,
  fav: 70,
  enps: 20,
  onb: 90,
  costPerExit: 6000,
};

export type ClimateSummary = {
  name: string;
  fav: number;
  enps: number | null;
  areas: { name: string; fav: number | null }[];
} | null;
type Model = ReturnType<typeof analyticsModel>;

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

/** Goals with the climate targets stored per organization (`analytics_goals`). */
export function goalsWithClimate(climate: AnalyticsClimate | undefined): Goals {
  if (!climate) return DEFAULT_GOALS;
  return {
    ...DEFAULT_GOALS,
    fav: climate.goals.favorabilityTarget,
    enps: climate.goals.enpsTarget,
  };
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
