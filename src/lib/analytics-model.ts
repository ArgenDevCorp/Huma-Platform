// Métricas de Analytics calculadas sobre la misma nómina que usan Nómina y Resumen.
// Todo depende del período (desde/hasta) y del área elegidos en los filtros.
import { activeOn, type PayrollPerson } from "@/lib/payroll-model";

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
export type AnalyticsFilters = { from: string; to: string; area: string; today: string };

const DAY = 86400000;
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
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
const tenureBucket = (d: number) =>
  d < 91 ? "0-3 m" : d < 182 ? "3-6 m" : d < 365 ? "6-12 m" : d < 730 ? "1-2 años" : "2+ años";
const TENURE_BUCKETS = ["0-3 m", "3-6 m", "6-12 m", "1-2 años", "2+ años"];
const ageOf = (birthday: string, at: string) =>
  birthday ? Math.floor(days(birthday, at) / 365.25) : NaN;
const fmtDay = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].toLowerCase()}`;

export function analyticsModel(allPeople: PayrollPerson[], f: AnalyticsFilters) {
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
  // Rotación anualizada del período: bajas / nómina promedio, llevada a 12 meses.
  const turnover = (a: string, b: string, xs = people) =>
    (exitsIn(a, b, xs).length / avgHeadcount(a, b, xs)) * (365 / Math.max(1, days(a, b) + 1)) * 100;

  // Períodos de comparación: el anterior de igual duración y el mismo del año pasado.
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

  // Onboarding estimado por fechas: un ingreso completa su onboarding a los 30 días.
  const onbDone = (xs: PayrollPerson[]) => xs.filter((p) => days(p.joined, f.today) >= 30).length;
  const onbRate = (xs: PayrollPerson[]) => (xs.length ? (onbDone(xs) / xs.length) * 100 : 0);
  const prevHires = hiresIn(prevFrom, prevTo);
  const lyHires = hiresIn(lyFrom, lyTo);
  const prevExits = exitsIn(prevFrom, prevTo);
  const lyExits = exitsIn(lyFrom, lyTo);

  const kpis: Kpi[] = [
    {
      key: "payroll",
      label: "Nómina actual",
      value: String(activeNow.length),
      unit: "personas",
      monthly: pctChange(activeNow.length, headcount(shift(to, { m: -1 }))),
      yearly: pctChange(activeNow.length, headcount(shift(to, { y: -1 }))),
      dir: "higherGood",
    },
    {
      key: "hires",
      label: "Ingresos",
      value: String(hires.length),
      unit: "del período",
      monthly: pctChange(hires.length, prevHires.length),
      yearly: pctChange(hires.length, lyHires.length),
      dir: "higherGood",
    },
    {
      key: "exits",
      label: "Bajas",
      value: String(exits.length),
      unit: "del período",
      monthly: pctChange(exits.length, prevExits.length),
      yearly: pctChange(exits.length, lyExits.length),
      dir: "lowerGood",
    },
    {
      key: "turnover",
      label: "Rotación",
      value: `${r1(turnover(f.from, to))}%`,
      unit: "anualizada",
      monthly: r1(turnover(f.from, to) - turnover(prevFrom, prevTo)),
      yearly: r1(turnover(f.from, to) - turnover(lyFrom, lyTo)),
      dir: "lowerGood",
    },
    {
      key: "net",
      label: "Variación neta de nómina",
      value: `${hires.length - exits.length >= 0 ? "+" : ""}${hires.length - exits.length}`,
      unit: "personas",
      monthly: hires.length - exits.length - (prevHires.length - prevExits.length),
      yearly: hires.length - exits.length - (lyHires.length - lyExits.length),
      dir: "higherGood",
    },
    {
      key: "tenure",
      label: "Antigüedad promedio",
      value: `${r1(avgTenure(to))} años`,
      monthly: pctChange(avgTenure(to), avgTenure(shift(to, { m: -1 }))),
      yearly: pctChange(avgTenure(to), avgTenure(shift(to, { y: -1 }))),
      dir: "higherGood",
    },
    {
      key: "toExit",
      label: "Promedio hasta la baja",
      value: `${r1(avgToExit(exits.length ? exits : allExits))} años`,
      monthly: pctChange(avgToExit(exits), avgToExit(prevExits)),
      yearly: pctChange(avgToExit(exits), avgToExit(lyExits)),
      dir: "higherGood",
    },
    {
      key: "onb",
      label: "Finalización de onboarding",
      value: `${Math.round(onbRate(hires))}%`,
      monthly: r1(onbRate(hires) - onbRate(prevHires)),
      yearly: r1(onbRate(hires) - onbRate(lyHires)),
      dir: "higherGood",
    },
  ];

  // Evolución mensual del año del "hasta", con el año anterior para comparar.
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
    range,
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
    { name: "Voluntarias", value: exits.filter((p) => p.exitType === "Renuncia").length },
    { name: "Involuntarias", value: exits.filter((p) => p.exitType === "Desvinculación").length },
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
    countBy(activeNow, (p) =>
      p.gender === "Mujer"
        ? "Mujeres"
        : p.gender === "Hombre"
          ? "Hombres"
          : p.gender
            ? "No binario / otro"
            : "No informado",
    ),
  ).map(([name, value]) => ({ name, value }));
  const byModality = sortedEntries(countBy(activeNow, (p) => p.modality)).map(([name, value]) => ({
    name,
    value,
  }));
  const byArea = sortedEntries(countBy(activeNow, (p) => p.dept)).map(([name, value]) => ({
    name,
    value,
  }));
  const countryEntries = sortedEntries(
    countBy(activeNow, (p) => (p.country && p.country !== "—" ? p.country : "Sin dato")),
  );
  const byCountry = [
    ...countryEntries.slice(0, 5).map(([name, value]) => ({ name, value })),
    ...(countryEntries.length > 5
      ? [{ name: "Otros", value: countryEntries.slice(5).reduce((s, [, v]) => s + v, 0) }]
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
  const byTenureBuckets = TENURE_BUCKETS.map((name) => ({ name, value: tenureNow.get(name) ?? 0 }));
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

  // Próximos aniversarios (desde hoy, 60 días)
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

  // Onboarding del período: etapas estimadas según los días desde el ingreso.
  const sinceJoin = (p: PayrollPerson) => days(p.joined, f.today);
  const stage = (min: number) => hires.filter((p) => sinceJoin(p) >= min).length;
  const onbFunnel = [
    { name: "Ingreso registrado", value: hires.length },
    { name: "Bienvenida enviada", value: stage(0) },
    { name: "Documentación completa", value: stage(3) },
    { name: "Kit enviado", value: stage(5) },
    { name: "Contrato firmado", value: stage(7) },
    { name: "Onboarding completado", value: stage(30) },
    { name: "Encuesta de primer mes respondida", value: Math.round(stage(35) * 0.85) },
  ];
  const inOnb = hires.filter((p) => sinceJoin(p) < 30).length;
  const onbKpis = [
    { label: "En onboarding", value: String(inOnb) },
    { label: "Iniciados", value: String(hires.length) },
    { label: "Completados", value: String(onbDone(hires)) },
    { label: "Tasa de finalización", value: `${Math.round(onbRate(hires))}%` },
  ];

  // Insights a partir de los datos del período
  const insights: string[] = [];
  const topExitArea = exitsByAreaDetail[0];
  if (topExitArea && exits.length)
    insights.push(
      `${topExitArea.area} concentra el ${Math.round((topExitArea.exits / exits.length) * 100)}% de las bajas del período (${topExitArea.exits} de ${exits.length}).`,
    );
  const earlyCount = exits.filter((p) => days(p.joined, p.exitDate) < 90).length;
  if (earlyCount)
    insights.push(
      `El ${Math.round((earlyCount / exits.length) * 100)}% de las bajas ocurrió durante los primeros 90 días.`,
    );
  const topTurnover = turnoverByArea.find((a) => a.value > 0);
  if (topTurnover)
    insights.push(
      `${topTurnover.name} tiene la rotación anualizada más alta: ${topTurnover.value}%.`,
    );
  const topGrowth = [...growthByArea].sort((a, b) => b.curr - b.prev - (a.curr - a.prev))[0];
  if (topGrowth && topGrowth.curr > topGrowth.prev)
    insights.push(
      `${topGrowth.area} es el área que más creció en el último año (+${topGrowth.curr - topGrowth.prev} personas).`,
    );
  if (hires.length)
    insights.push(
      `La tasa de finalización de onboarding del período es del ${Math.round(onbRate(hires))}%.`,
    );
  const voluntary = exitTypes[0].value;
  if (exits.length)
    insights.push(
      `${Math.round((voluntary / exits.length) * 100)}% de las bajas del período fueron voluntarias.`,
    );
  if (!insights.length) insights.push("No hay ingresos ni bajas en el período elegido.");

  // Retención por cohorte: de quienes ingresaron cada trimestre, qué % sigue a los 3, 6 y 12 meses.
  // Una celda queda vacía (null) si todavía no pasó ese tiempo para toda la cohorte.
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
        cohort: `T${q} ${start.slice(2, 4)}`,
        hires: cohort.length,
        m3: at(3),
        m6: at(6),
        m12: at(12),
      };
    })
    .filter((c) => c.hires > 0);

  // Rotación de los últimos 12 meses por área (más estable que la del período para comparar áreas).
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

// ---------- Metas, costo y alertas ----------
export type Goals = {
  /** Rotación anualizada máxima (%). */ turnover: number;
  /** Máximo de bajas antes de los 6 meses, como % de las bajas. */ early: number;
  /** Favorabilidad mínima de clima (%). */ fav: number;
  /** eNPS mínimo. */ enps: number;
  /** Finalización de onboarding mínima (%). */ onb: number;
  /** Costo estimado de reemplazar a una persona (USD). */ costPerExit: number;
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

/** Estado de cada meta con el valor actual. */
export function goalStatus(m: Model, climate: ClimateSummary, g: Goals) {
  const s = m.summary;
  const rows = [
    {
      key: "turnover",
      label: "Rotación anualizada",
      value: s.turnover,
      target: g.turnover,
      unit: "%",
      ok: s.turnover <= g.turnover,
      rule: `≤ ${g.turnover}%`,
    },
    {
      key: "early",
      label: "Bajas antes de 6 meses",
      value: s.earlyShare,
      target: g.early,
      unit: "%",
      ok: s.earlyShare <= g.early,
      rule: `≤ ${g.early}% de las bajas`,
    },
    {
      key: "onb",
      label: "Onboarding completado",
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
      label: "Favorabilidad de clima",
      value: climate.fav,
      target: g.fav,
      unit: "%",
      ok: climate.fav >= g.fav,
      rule: `≥ ${g.fav}%`,
    });
    if (climate.enps !== null)
      rows.push({
        key: "enps",
        label: "eNPS",
        value: climate.enps,
        target: g.enps,
        unit: "",
        ok: climate.enps >= g.enps,
        rule: `≥ ${g.enps > 0 ? "+" : ""}${g.enps}`,
      });
  }
  return rows;
}

/** Costo estimado de las bajas del período (bajas × costo de reemplazo). */
export function turnoverCost(m: Model, g: Goals) {
  return {
    total: m.summary.exits * g.costPerExit,
    voluntary: m.summary.voluntaryExits * g.costPerExit,
    early: m.summary.earlyExits * g.costPerExit,
  };
}

/** Correlación de Pearson entre dos series (null si no alcanza para calcularla). */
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

/** Clima vs. rotación por área: favorabilidad de la última encuesta y rotación de los últimos 12 meses. */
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

export type Alert = { level: "alta" | "media"; text: string };
/** Alertas: lo que se sale de lo esperado y merece atención. */
export function buildAlerts(m: Model, climate: ClimateSummary, g: Goals): Alert[] {
  const alerts: Alert[] = [];
  const s = m.summary;
  if (s.turnover > g.turnover)
    alerts.push({
      level: s.turnover > g.turnover * 1.5 ? "alta" : "media",
      text: `La rotación anualizada es ${s.turnover}%, por encima de la meta de ${g.turnover}%.`,
    });
  for (const a of m.turnover12ByArea) {
    if (m.turnover12 > 0 && a.exits >= 3 && a.value >= m.turnover12 * 2) {
      alerts.push({
        level: "alta",
        text: `${a.name} rota ${(a.value / m.turnover12).toFixed(1).replace(".", ",")} veces más que el promedio en los últimos 12 meses (${a.value}% vs. ${m.turnover12}%).`,
      });
    }
  }
  if (s.exits >= 3 && s.earlyShare > g.early)
    alerts.push({
      level: "media",
      text: `El ${s.earlyShare}% de las bajas del período fue antes de los 6 meses (meta: ${g.early}% o menos). Revisá selección y onboarding.`,
    });
  if (climate) {
    for (const a of climate.areas)
      if (a.fav !== null && a.fav < 60)
        alerts.push({
          level: a.fav < 50 ? "alta" : "media",
          text: `En ${a.name} la favorabilidad de clima es ${a.fav}% (${climate.name}).`,
        });
    if (climate.enps !== null && climate.enps < g.enps)
      alerts.push({
        level: climate.enps < 0 ? "alta" : "media",
        text: `El eNPS es ${climate.enps > 0 ? "+" : ""}${climate.enps}, por debajo de la meta de ${g.enps > 0 ? "+" : ""}${g.enps}.`,
      });
  }
  if (s.hires >= 3 && s.onbRate < g.onb)
    alerts.push({
      level: "media",
      text: `Solo el ${s.onbRate}% de los ingresos del período completó el onboarding (meta: ${g.onb}%).`,
    });
  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "alta" ? -1 : 1));
}
