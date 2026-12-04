import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";
import {
  DEFAULT_GOALS,
  analyticsModel,
  buildAlerts,
  climateVsTurnover,
  goalStatus,
  turnoverCost,
  type ClimateSummary,
  type Direction,
  type Goals,
  type KpiKey,
} from "@/lib/analytics-model";

const GOALS_KEY = "huma-analytics-goals";
import { downloadBlob } from "@/lib/file-store";
import { ALL_AREAS, DEMO_RUNS, analyzeRun, type SurveyRun } from "@/lib/survey-results";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  CalendarIcon,
  TrendingDown,
  TrendingUp,
  Users,
  UserMinus,
  UserPlus,
  Repeat,
  Clock,
  Hourglass,
  Sparkles,
  CheckCircle2,
  Activity,
  Award,
  Download,
  AlertTriangle,
  Target,
  Pencil,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "@/components/chart-card";

export const Route = createFileRoute("/dashboard/analytics")({
  head: () => humaHead("Analytics", "Métricas de rotación, clima laboral y satisfacción por área."),
  component: Analytics,
});

// ---------- Paleta del brief: ciruela, lima, rosa, lila y celeste (datos y UI) ----------
const VIOLET = "#3A1747"; // ciruela
const VIOLET_SOFT = "#7254C9"; // violeta (lila oscurecido) · 5.5:1
const VIOLET_GHOST = "#8A7799"; // ciruela apagado, para "año anterior" · 4:1
const TURQ = "#3E77BD"; // azul (celeste oscurecido) · 4.6:1
const TURQ_SOFT = "#6E8A0A"; // lima oscurecido · 4:1
const TURQ_GHOST = "#F6FEC7";
const ROSE = "#D6457F"; // rosa profundo · 4.2:1

// Los datos de nómina, rotación, ingresos, composición, onboarding e insights se calculan
// en src/lib/analytics-model.ts con las mismas personas que Nómina.
const KPI_ICONS: Record<KpiKey, typeof Users> = {
  payroll: Users,
  hires: UserPlus,
  exits: UserMinus,
  turnover: Repeat,
  net: Activity,
  tenure: Clock,
  toExit: Hourglass,
  onb: CheckCircle2,
};
// Unidad de la variación: porcentaje, puntos porcentuales o personas.
const DELTA_UNIT: Record<KpiKey, string> = {
  payroll: "%",
  hires: "%",
  exits: "%",
  turnover: " pp",
  net: "",
  tenure: "%",
  toExit: "%",
  onb: " pp",
};

const PALETTE = [VIOLET, VIOLET_SOFT, ROSE, TURQ, TURQ_SOFT, VIOLET_GHOST];

// ---------- Helpers ----------
function DeltaPill({
  value,
  suffix,
  dir = "neutral",
  unit = "%",
}: {
  value: number;
  suffix: string;
  dir?: Direction;
  unit?: string;
}) {
  const Icon = value >= 0 ? TrendingUp : TrendingDown;
  const good = dir === "neutral" ? value >= 0 : dir === "higherGood" ? value >= 0 : value <= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        good ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
      )}
    >
      <Icon className="h-3 w-3" />
      {value > 0 ? "+" : ""}
      {value}
      {unit} {suffix}
    </span>
  );
}

function DateField({
  label,
  date,
  onChange,
}: {
  label: string;
  date?: Date;
  onChange: (d?: Date) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              "w-[150px] justify-start text-left font-normal",
              !date && "text-muted-foreground",
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {date ? format(date, "dd MMM yyyy", { locale: es }) : "Elegir"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar
            mode="single"
            selected={date}
            onSelect={onChange}
            initialFocus
            className="p-3 pointer-events-auto"
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function SectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-lg font-semibold tracking-tight scroll-mt-24">
      {children}
    </h2>
  );
}

/** Misma escala que en Encuestas: lima fortaleza, celeste atención, rosa foco. */
const heatClass = (v: number | null) =>
  v === null
    ? "bg-muted/50 text-muted-foreground"
    : v >= 75
      ? "bg-lima text-ciruela"
      : v >= 60
        ? "bg-celeste/60 text-ciruela"
        : "bg-rosa text-ciruela";

// Onboarding funnel — taller, gradient, with conversion % between steps
function OnboardingFunnel({ data }: { data: { name: string; value: number }[] }) {
  const max = data[0].value;
  return (
    <div className="space-y-2 px-2 py-2">
      {data.map((step, i) => {
        const widthPct = (step.value / max) * 100;
        const prev = i > 0 ? data[i - 1].value : null;
        const conv = prev ? Math.round((step.value / prev) * 100) : null;
        const t = i / Math.max(1, data.length - 1);
        // Gradient color from violet → turquoise
        const bg = `linear-gradient(90deg, color-mix(in srgb, ${VIOLET} ${(1 - t) * 100}%, ${TURQ} ${t * 100}%), color-mix(in srgb, ${VIOLET_SOFT} ${(1 - t) * 100}%, ${TURQ_SOFT} ${t * 100}%))`;
        return (
          <div key={step.name}>
            {conv != null && (
              <div className="flex items-center justify-center pb-2">
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  ↓ {conv}% avanza
                </span>
              </div>
            )}
            <div className="flex items-center gap-3">
              <div className="w-56 text-right text-sm font-medium text-foreground/80">
                {step.name}
              </div>
              <div className="relative flex-1">
                <div
                  className="flex h-14 items-center justify-end rounded-xl px-4 text-sm font-semibold text-white shadow-sm transition-all"
                  style={{ width: `${Math.max(widthPct, 12)}%`, background: bg }}
                >
                  {step.value} personas
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Section nav ----------
// Pestañas: Panorama responde las preguntas clave; el detalle queda en cada pestaña.
const SECTIONS = [
  { id: "panorama", label: "Panorama" },
  { id: "nomina", label: "Nómina y crecimiento" },
  { id: "rotacion", label: "Rotación y salidas" },
  { id: "composition", label: "Composición" },
  { id: "onboarding", label: "Onboarding" },
  { id: "climate", label: "Clima" },
  { id: "all", label: "Ver todo" },
] as const;

// ---------- Page ----------
function Analytics() {
  const [from, setFrom] = useState<Date | undefined>(new Date(new Date().getFullYear(), 0, 1));
  const [to, setTo] = useState<Date | undefined>(new Date());
  const [month, setMonth] = useState<string>("all");
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [area, setArea] = useState<string>("all");
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("panorama");
  const [downloadOpen, setDownloadOpen] = useState(false);

  // Mes y año fijan el período; "Desde" y "Hasta" permiten ajustarlo a mano.
  const isoOf = (d: Date) => d.toLocaleDateString("sv-SE");
  const today = isoOf(new Date());
  const applyPeriod = (y: string, m: string) => {
    const start = m === "all" ? `${y}-01-01` : `${y}-${m.padStart(2, "0")}-01`;
    const endDate = m === "all" ? new Date(Number(y), 11, 31) : new Date(Number(y), Number(m), 0);
    const end = isoOf(endDate) > today ? today : isoOf(endDate);
    setFrom(new Date(`${start}T12:00:00`));
    setTo(new Date(`${end}T12:00:00`));
  };
  const store = usePeopleStore();
  const people = useMemo(() => payrollModel(store, today).all, [store, today]);
  const a = useMemo(
    () =>
      analyticsModel(people, {
        from: from ? isoOf(from) : `${year}-01-01`,
        to: to ? isoOf(to) : today,
        area,
        today,
      }),
    [people, from, to, area, today, year],
  );
  const {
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
    smartInsights,
  } = a;

  // Clima y encuestas: la última encuesta de clima finalizada y la evolución de clima y pulsos.
  const clima = useMemo(() => {
    let finished: SurveyRun[] = [];
    try {
      finished = JSON.parse(localStorage.getItem("huma-surveys-finished") ?? "[]") as SurveyRun[];
    } catch {
      /* sin almacenamiento */
    }
    const runs = [...finished, ...DEMO_RUNS]
      .filter((r) => r.area === ALL_AREAS)
      .sort((x, y) => x.date.localeCompare(y.date));
    const latest = [...runs].reverse().find((r) => r.categoryId === "clima");
    if (!latest) return null;
    const rep = analyzeRun(latest, runs, people);
    const evolution = runs
      .filter((r) => (r.categoryId === "clima" || r.categoryId === "pulse") && r.date <= today)
      .map((r) => {
        const x = r.id === latest.id ? rep : analyzeRun(r, runs, people);
        return {
          q: r.name.replace(/^Pulso mensual · /, "Pulso ").replace(/^Clima laboral /, "Clima "),
          value: x.overall.fav,
          enps: x.nps[0]?.score ?? null,
        };
      });
    return { rep, evolution };
  }, [people, today]);
  // Meses futuros: sin datos (null) en lugar de 0, para que la línea no caiga.
  const monthlyChart = monthly.map((m) =>
    m.payroll ? m : { ...m, hires: null, exits: null, payroll: null },
  );
  const favByArea = (clima?.rep.areas ?? [])
    .filter((x) => x.fav !== null)
    .map((x) => ({ area: x.name, value: x.fav as number }))
    .sort((x, y) => y.value - x.value);
  const favEvolution = clima?.evolution ?? [];
  const dimensions = (clima?.rep.dims ?? []).map((d) => ({ dim: d.name, value: d.fav }));
  const heatmapDims = dimensions.map((d) => d.dim);
  const heatmap = (clima?.rep.areas ?? [])
    .filter((x) => x.fav !== null)
    .map((x) => ({ area: x.name, scores: heatmapDims.map((d) => x.dims[d] ?? null) }));
  const yearOptions = Array.from(
    { length: Number(today.slice(0, 4)) - 2019 + 1 },
    (_, i) => 2019 + i,
  ).reverse();

  const tooltipStyle = useMemo(
    () => ({
      background: "var(--popover)",
      border: "1px solid var(--border)",
      borderRadius: 8,
      fontSize: 12,
    }),
    [],
  );

  // Cada bloque pertenece a una pestaña.
  const TAB_OF: Record<string, string> = {
    panorama: "panorama",
    summary: "nomina",
    payroll: "nomina",
    hires: "nomina",
    cohorts: "nomina",
    cost: "rotacion",
    turnover: "rotacion",
    exits: "rotacion",
    composition: "composition",
    onboarding: "onboarding",
    climate: "climate",
    climateTurnover: "climate",
  };
  const show = (id: string) => section === "all" || TAB_OF[id] === section;

  // ---------- Metas, alertas y costo ----------
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [goalsOpen, setGoalsOpen] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(GOALS_KEY);
      if (raw) setGoals({ ...DEFAULT_GOALS, ...(JSON.parse(raw) as Partial<Goals>) });
    } catch {
      /* sin almacenamiento */
    }
  }, []);
  const saveGoals = (g: Goals) => {
    setGoals(g);
    try {
      localStorage.setItem(GOALS_KEY, JSON.stringify(g));
    } catch {
      /* sin almacenamiento */
    }
    setGoalsOpen(false);
    toast.success("Metas actualizadas");
  };
  const climateSummary: ClimateSummary = clima
    ? {
        name: clima.rep.run.name,
        fav: clima.rep.overall.fav,
        enps: clima.rep.nps[0]?.score ?? null,
        areas: clima.rep.areas.map((x) => ({ name: x.name, fav: x.fav })),
      }
    : null;
  const goalRows = goalStatus(a, climateSummary, goals);
  const alerts = buildAlerts(a, climateSummary, goals);
  const cost = turnoverCost(a, goals);
  const cvt = climateVsTurnover(a, climateSummary);
  const sm = a.summary;
  const usd = (n: number) => `USD ${n.toLocaleString("es-AR")}`;
  const growthPct = sm.headcountYearAgo
    ? Math.round(((sm.headcount - sm.headcountYearAgo) / sm.headcountYearAgo) * 100)
    : 0;
  const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
  const questions: {
    q: string;
    value: string;
    small?: boolean;
    answer: string;
    status?: { ok: boolean; label: string };
    tab: (typeof SECTIONS)[number]["id"];
  }[] = [
    {
      q: "¿Estamos creciendo?",
      value: signed(sm.net),
      answer: `${sm.hires} ingresos y ${sm.exits} bajas en el período. Nómina actual: ${sm.headcount} personas (${signed(growthPct)}% en un año).`,
      tab: "nomina",
    },
    {
      q: "¿Se va la gente?",
      value: `${sm.turnover}%`,
      answer: `Rotación anualizada del período. ${sm.earlyShare}% de las bajas fue antes de los 6 meses.`,
      status: {
        ok: sm.turnover <= goals.turnover,
        label:
          sm.turnover <= goals.turnover
            ? `Dentro de la meta (≤ ${goals.turnover}%)`
            : `Sobre la meta (≤ ${goals.turnover}%)`,
      },
      tab: "rotacion",
    },
    {
      q: "¿Por qué se van?",
      value: sm.topReason?.name ?? "—",
      small: true,
      answer: sm.exits
        ? `Es el motivo más frecuente (${sm.topReason?.value} de ${sm.exits} bajas). ${sm.voluntaryShare}% fueron renuncias.`
        : "No hubo bajas en el período.",
      tab: "rotacion",
    },
    {
      q: "¿Cuánto nos cuesta?",
      value: usd(cost.total),
      small: true,
      answer: `Costo estimado de reemplazar ${sm.exits} personas (${usd(goals.costPerExit)} c/u). ${usd(cost.early)} son de bajas tempranas.`,
      tab: "rotacion",
    },
    {
      q: "¿Cómo está el clima?",
      value: clima ? `${clima.rep.overall.fav}%` : "—",
      answer: clima
        ? `Favorabilidad en ${clima.rep.run.name}${clima.rep.nps[0] ? ` · eNPS ${signed(clima.rep.nps[0].score)}` : ""}.`
        : "Todavía no hay encuestas de clima finalizadas.",
      status: clima
        ? {
            ok: clima.rep.overall.fav >= goals.fav,
            label:
              clima.rep.overall.fav >= goals.fav
                ? `Dentro de la meta (≥ ${goals.fav}%)`
                : `Bajo la meta (≥ ${goals.fav}%)`,
          }
        : undefined,
      tab: "climate",
    },
  ];

  return (
    <div className="space-y-10">
      {/* Title + period */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>ANALYTICS</PageTitle>
        <div className="flex flex-wrap items-end gap-3">
          <DateField label="Desde" date={from} onChange={setFrom} />
          <DateField label="Hasta" date={to} onChange={setTo} />
          <Button onClick={() => setDownloadOpen(true)} variant="outline" className="gap-2">
            <Download className="h-4 w-4" /> Descargar resumen
          </Button>
        </div>
      </div>

      {/* Generic filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Mes</Label>
          <Select
            value={month}
            onValueChange={(v) => {
              setMonth(v);
              applyPeriod(year, v);
            }}
          >
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {[
                "Enero",
                "Febrero",
                "Marzo",
                "Abril",
                "Mayo",
                "Junio",
                "Julio",
                "Agosto",
                "Septiembre",
                "Octubre",
                "Noviembre",
                "Diciembre",
              ].map((m, i) => (
                <SelectItem key={m} value={String(i + 1)}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Año</Label>
          <Select
            value={year}
            onValueChange={(v) => {
              setYear(v);
              applyPeriod(v, month);
            }}
          >
            <SelectTrigger className="w-[120px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Área</Label>
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las áreas</SelectItem>
              {a.areas.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Section chips */}
      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => {
          const active = section === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-all",
                active
                  ? "border-transparent text-white shadow-sm"
                  : "border-border bg-card text-foreground/70 hover:border-primary/40 hover:text-foreground",
              )}
              style={active ? { background: VIOLET } : undefined}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {/* Panorama: las preguntas clave, alertas y metas */}
      {show("panorama") && (
        <section className="space-y-4">
          <SectionTitle id="panorama">Panorama</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {questions.map((q) => (
              <Card key={q.q} className="flex flex-col p-5">
                <p className="text-xs font-semibold text-muted-foreground">{q.q}</p>
                <p
                  className={cn(
                    "mt-2 font-display font-extrabold leading-tight",
                    q.small ? "text-xl" : "text-3xl",
                  )}
                >
                  {q.value}
                </p>
                <p className="mt-1.5 text-sm leading-snug text-foreground/80">{q.answer}</p>
                {q.status && (
                  <span
                    className={cn(
                      "mt-3 self-start rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      q.status.ok ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
                    )}
                  >
                    {q.status.label}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSection(q.tab)}
                  className="mt-auto self-start pt-3 text-xs font-semibold text-primary hover:underline"
                >
                  Ver detalle →
                </button>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
            <Card className="p-5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <h3 className="font-semibold">Alertas</h3>
                <span className="text-xs text-muted-foreground">
                  · lo que se sale de lo esperado
                </span>
              </div>
              {alerts.length ? (
                <ul className="mt-4 space-y-2.5">
                  {alerts.map((al, i) => (
                    <li key={i} className="flex gap-3 rounded-xl border border-border p-3 text-sm">
                      <span
                        className={cn(
                          "h-fit shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase",
                          al.level === "alta"
                            ? "bg-rosa text-ciruela"
                            : "bg-celeste/70 text-ciruela",
                        )}
                      >
                        {al.level}
                      </span>
                      <span className="leading-snug">{al.text}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 rounded-xl bg-lima/30 p-3 text-sm">
                  Sin alertas: todos los indicadores están dentro de las metas.
                </p>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold">Metas</h3>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => setGoalsOpen(true)}
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar metas
                </Button>
              </div>
              <ul className="mt-4 space-y-2">
                {goalRows.map((g) => (
                  <li
                    key={g.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">{g.label}</p>
                      <p className="text-xs text-muted-foreground">Meta {g.rule}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-display text-lg font-extrabold">
                        {g.key === "enps" ? signed(g.value) : g.value}
                        {g.unit}
                      </span>
                      <span
                        className={cn(
                          "grid h-6 w-6 place-items-center rounded-full",
                          g.ok ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
                        )}
                        aria-label={g.ok ? "Cumple" : "No cumple"}
                      >
                        {g.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Lo que dicen los datos</h3>
            </div>
            <ol className="mt-4 grid gap-3 md:grid-cols-2">
              {smartInsights.map((t, i) => (
                <li key={i} className="flex gap-3 text-sm leading-relaxed">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lima text-[11px] font-bold text-ciruela">
                    {i + 1}
                  </span>
                  <span>{t}</span>
                </li>
              ))}
            </ol>
          </Card>
        </section>
      )}

      {/* 1. Indicadores del período */}
      {show("summary") && (
        <section className="space-y-3">
          <SectionTitle id="summary">Indicadores del período</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((k) => {
              const Icon = KPI_ICONS[k.key];
              return (
                <Card key={k.key} className="p-5">
                  <div className="flex items-start justify-between">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">{k.label}</p>
                      <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
                      {k.unit && <p className="text-xs text-muted-foreground">{k.unit}</p>}
                    </div>
                    <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <DeltaPill
                      value={k.monthly}
                      suffix={
                        k.key === "payroll" || k.key === "tenure"
                          ? "vs mes ant."
                          : "vs período ant."
                      }
                      dir={k.dir}
                      unit={DELTA_UNIT[k.key]}
                    />
                    <DeltaPill
                      value={k.yearly}
                      suffix="vs año ant."
                      dir={k.dir}
                      unit={DELTA_UNIT[k.key]}
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Evolución de nómina */}
      {show("payroll") && (
        <section className="space-y-3">
          <SectionTitle id="payroll">Evolución de nómina</SectionTitle>
          <ChartCard
            title="Ingresos, bajas y nómina total"
            subtitle="Ingresos y bajas del mes (eje izquierdo) · nómina a fin de mes (eje derecho)"
            data={monthly}
            filename="evolucion-nomina"
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                {/* Cada magnitud con su eje, y los meses que todavía no pasaron quedan vacíos. */}
                <ComposedChart data={monthlyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis
                    yAxisId="l"
                    stroke="var(--muted-foreground)"
                    fontSize={12}
                    allowDecimals={false}
                  />
                  <YAxis
                    yAxisId="r"
                    orientation="right"
                    stroke="var(--muted-foreground)"
                    fontSize={12}
                    domain={["dataMin - 10", "dataMax + 10"]}
                    allowDecimals={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    yAxisId="l"
                    dataKey="hiresPrev"
                    name="Ingresos año ant."
                    fill={VIOLET_GHOST}
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    yAxisId="l"
                    dataKey="hires"
                    name="Ingresos"
                    fill={VIOLET}
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar yAxisId="l" dataKey="exits" name="Bajas" fill={ROSE} radius={[6, 6, 0, 0]} />
                  <Line
                    yAxisId="r"
                    type="linear"
                    dataKey="payroll"
                    name="Nómina a fin de mes"
                    stroke={TURQ}
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    connectNulls={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </section>
      )}

      {/* Costo de la rotación */}
      {show("cost") && (
        <section className="space-y-3">
          <SectionTitle id="cost">Costo de la rotación</SectionTitle>
          <Card className="grid gap-4 p-5 md:grid-cols-[1.2fr_1fr_1fr_1fr] md:items-center">
            <div>
              <p className="text-xs text-muted-foreground">
                Costo estimado de las bajas del período
              </p>
              <p className="mt-1 font-display text-4xl font-extrabold">{usd(cost.total)}</p>
              <button
                type="button"
                onClick={() => setGoalsOpen(true)}
                className="mt-1 text-xs font-medium text-primary hover:underline"
              >
                Supuesto: {usd(goals.costPerExit)} por reemplazo · editar
              </button>
            </div>
            {[
              {
                label: "Renuncias",
                value: cost.voluntary,
                hint: `${sm.voluntaryExits} bajas voluntarias`,
              },
              {
                label: "Bajas tempranas (< 6 meses)",
                value: cost.early,
                hint: `${sm.earlyExits} bajas · inversión que no llegó a rendir`,
              },
              {
                label: "Por persona en nómina",
                value: sm.headcount ? Math.round(cost.total / sm.headcount) : 0,
                hint: "Costo de rotación por colaborador",
              },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-border p-4">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-xl font-bold">{usd(k.value)}</p>
                <p className="text-xs text-muted-foreground">{k.hint}</p>
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* 3. Rotación y permanencia */}
      {show("turnover") && (
        <section className="space-y-3">
          <SectionTitle id="turnover">Rotación y permanencia</SectionTitle>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <ChartCard
              title="Bajas por área"
              subtitle="Cantidad y tasa de rotación (%)"
              data={exitsByAreaDetail}
              filename="bajas-por-area"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={exitsByAreaDetail} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis
                      dataKey="area"
                      type="category"
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      width={100}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="exits" name="Bajas" fill={VIOLET} radius={[0, 6, 6, 0]} />
                    <Bar dataKey="rate" name="Rotación %" fill={TURQ} radius={[0, 6, 6, 0]} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Bajas por antigüedad"
              subtitle="Detectar bajas tempranas"
              data={exitsByTenure}
              filename="bajas-por-antiguedad"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={exitsByTenure}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="range" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" name="Bajas" fill={VIOLET} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Promedio de permanencia por área"
              subtitle="En años"
              data={tenureByArea}
              filename="permanencia-area"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tenureByArea} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis
                      dataKey="area"
                      type="category"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      width={100}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="years" fill={TURQ} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Rotación acumulada anual"
              subtitle="% acumulado mes a mes vs. año anterior"
              data={cumulativeTurnover}
              filename="rotacion-acumulada"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={cumulativeTurnover}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="prev"
                      name="Año anterior"
                      stroke={VIOLET_GHOST}
                      strokeDasharray="5 4"
                      strokeWidth={2}
                      fill="none"
                    />
                    <Area
                      type="monotone"
                      dataKey="current"
                      name="Año actual"
                      stroke={VIOLET}
                      fill={VIOLET}
                      fillOpacity={0.25}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Rotación temprana"
              subtitle="Bajas antes de los 6 meses de antigüedad (%)"
              data={earlyTurnover}
              filename="rotacion-temprana"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={earlyTurnover}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis yAxisId="l" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis
                      yAxisId="r"
                      orientation="right"
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      unit="%"
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      yAxisId="l"
                      dataKey="exits"
                      name="Bajas < 6 meses"
                      fill={TURQ}
                      radius={[6, 6, 0, 0]}
                    />
                    <Line
                      yAxisId="r"
                      type="monotone"
                      dataKey="rate"
                      name="Rotación temprana %"
                      stroke={VIOLET}
                      strokeWidth={2}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Rotación por país"
              subtitle="Tasa anual (%)"
              data={turnoverByCountry}
              filename="rotacion-pais"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={turnoverByCountry}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" name="Rotación %" fill={TURQ} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        </section>
      )}

      {/* Salidas */}
      {show("exits") && (
        <section className="space-y-3">
          <SectionTitle id="exits">Salidas</SectionTitle>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <ChartCard
              title="Tipo de salida"
              subtitle="Voluntarias vs. involuntarias"
              data={exitTypes}
              filename="tipo-salida"
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip contentStyle={tooltipStyle} />
                    <Pie
                      data={exitTypes}
                      dataKey="value"
                      nameKey="name"
                      outerRadius={80}
                      innerRadius={45}
                      paddingAngle={2}
                    >
                      {exitTypes.map((_, i) => (
                        <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
            <ChartCard title="Motivos de salida" data={exitReasons} filename="motivos-salida">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={exitReasons} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis
                      dataKey="name"
                      type="category"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      width={130}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" name="Bajas" fill={VIOLET} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        </section>
      )}

      {/* Ingresos */}
      {show("hires") && (
        <section className="space-y-3">
          <SectionTitle id="hires">Ingresos y crecimiento</SectionTitle>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <ChartCard
              title="Ingresos por año"
              subtitle="Últimos 5 años"
              data={hiresByYear}
              filename="ingresos-anio"
              className="lg:col-span-2"
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hiresByYear}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="year" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" name="Ingresos" fill={TURQ} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
            <ChartCard
              title="Crecimiento de nómina por área"
              subtitle="Año actual vs. año anterior"
              data={growthByArea}
              filename="crecimiento-area"
              className="lg:col-span-2"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={growthByArea}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="area" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="prev"
                      name="Año anterior"
                      fill={TURQ_SOFT}
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar dataKey="curr" name="Actual" fill={VIOLET} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        </section>
      )}

      {/* Retención por cohorte */}
      {show("cohorts") && (
        <section className="space-y-3">
          <SectionTitle id="cohorts">Retención por cohorte de ingreso</SectionTitle>
          <Card className="p-5">
            <p className="text-xs text-muted-foreground">
              De las personas que ingresaron cada trimestre, qué porcentaje sigue en la empresa a
              los 3, 6 y 12 meses. Lima: 90% o más · celeste: 75–89% · rosa: menos de 75%.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[480px] border-separate border-spacing-1 text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="text-left font-semibold">Cohorte</th>
                    <th className="font-semibold">Ingresos</th>
                    <th className="font-semibold">3 meses</th>
                    <th className="font-semibold">6 meses</th>
                    <th className="font-semibold">12 meses</th>
                  </tr>
                </thead>
                <tbody>
                  {a.cohortRetention.map((c) => (
                    <tr key={c.cohort}>
                      <td className="pr-2 font-medium">{c.cohort}</td>
                      <td className="text-center text-muted-foreground">{c.hires}</td>
                      {[c.m3, c.m6, c.m12].map((v, i) => (
                        <td
                          key={i}
                          className={cn(
                            "rounded-md py-2 text-center font-semibold",
                            v === null
                              ? "bg-muted/50 text-muted-foreground"
                              : v >= 90
                                ? "bg-lima text-ciruela"
                                : v >= 75
                                  ? "bg-celeste/60 text-ciruela"
                                  : "bg-rosa text-ciruela",
                          )}
                        >
                          {v === null ? "—" : `${v}%`}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      )}

      {/* 4. Composición actual */}
      {show("composition") && (
        <section className="space-y-3">
          <SectionTitle id="composition">Composición actual de la nómina</SectionTitle>
          <div className="grid gap-4 lg:grid-cols-3">
            {[
              {
                title: "Distribución por área",
                data: byArea,
                type: "hbar" as const,
                file: "comp-area",
              },
              {
                title: "Distribución por país",
                data: byCountry,
                type: "hbar" as const,
                file: "comp-pais",
              },
              {
                title: "Distribución por rango etario",
                data: byAge,
                type: "bar" as const,
                file: "comp-edad",
              },
              {
                title: "Nómina por género",
                data: byGender,
                type: "hbar" as const,
                file: "comp-genero",
              },
              {
                title: "Nómina por modalidad",
                data: byModality,
                type: "hbar" as const,
                file: "comp-modalidad",
              },
            ].map((c) => (
              <ChartCard key={c.title} title={c.title} data={c.data} filename={c.file}>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    {c.type === "hbar" ? (
                      <BarChart data={c.data} layout="vertical" margin={{ right: 32 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis
                          type="number"
                          stroke="var(--muted-foreground)"
                          fontSize={12}
                          allowDecimals={false}
                        />
                        <YAxis
                          dataKey="name"
                          type="category"
                          stroke="var(--muted-foreground)"
                          fontSize={11}
                          width={110}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Bar dataKey="value" name="Personas" fill={VIOLET} radius={[0, 6, 6, 0]}>
                          <LabelList
                            dataKey="value"
                            position="right"
                            fontSize={11}
                            fill="var(--foreground)"
                          />
                        </Bar>
                      </BarChart>
                    ) : (
                      <BarChart data={c.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                        <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Bar dataKey="value" fill={VIOLET} radius={[6, 6, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            ))}

            <ChartCard
              title="Distribución por antigüedad"
              data={byTenureBuckets}
              filename="comp-antiguedad"
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byTenureBuckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" fill={TURQ} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <Card className="p-5 lg:col-span-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">Próximos aniversarios laborales</h3>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {upcomingAnniversaries.map((p) => (
                  <div key={p.name} className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.area}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">{p.date}</span>
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {p.years} años
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </section>
      )}

      {/* 5. Onboarding */}
      {show("onboarding") && (
        <section className="space-y-3">
          <SectionTitle id="onboarding">Onboarding</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {onbKpis.map((k) => (
              <Card key={k.label} className="p-4">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-xl font-bold tracking-tight">{k.value}</p>
              </Card>
            ))}
          </div>
          <ChartCard
            title="Embudo de onboarding"
            subtitle="Ingresos del período · etapas estimadas según los días desde el ingreso"
            data={onbFunnel}
            filename="embudo-onboarding"
          >
            <OnboardingFunnel data={onbFunnel} />
          </ChartCard>
        </section>
      )}

      {/* Clima vs. rotación */}
      {show("climateTurnover") && cvt.points.length > 2 && (
        <section className="space-y-3">
          <SectionTitle id="climateTurnover">Clima vs. rotación por área</SectionTitle>
          <ChartCard
            title="¿Las áreas con peor clima rotan más?"
            subtitle={`Favorabilidad (${climateSummary?.name}) vs. rotación de los últimos 12 meses`}
            data={cvt.points}
            filename="clima-vs-rotacion"
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 16, right: 24, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    type="number"
                    dataKey="fav"
                    name="Favorabilidad"
                    unit="%"
                    domain={["dataMin - 5", "dataMax + 5"]}
                    stroke="var(--muted-foreground)"
                    fontSize={12}
                  />
                  <YAxis
                    type="number"
                    dataKey="turnover"
                    name="Rotación 12 meses"
                    unit="%"
                    stroke="var(--muted-foreground)"
                    fontSize={12}
                  />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: "3 3" }} />
                  <Scatter data={cvt.points} fill={VIOLET}>
                    <LabelList
                      dataKey="area"
                      position="top"
                      fontSize={11}
                      fill="var(--foreground)"
                    />
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-3 text-sm">
              {cvt.r === null
                ? "No hay suficientes áreas para comparar."
                : cvt.r <= -0.3
                  ? `Sí: las áreas con menor favorabilidad tienden a rotar más (correlación ${cvt.r.toString().replace(".", ",")}). Priorizá las de arriba a la izquierda: peor clima y más rotación.`
                  : cvt.r >= 0.3
                    ? `No en este caso: la rotación no baja con mejor clima (correlación ${cvt.r.toString().replace(".", ",")}). Revisá otros motivos de salida.`
                    : `La relación es débil (correlación ${cvt.r.toString().replace(".", ",")}): el clima no explica por sí solo la rotación de cada área.`}
            </p>
          </ChartCard>
        </section>
      )}

      {/* 6. Clima y experiencia */}
      {show("climate") && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <SectionTitle id="climate">Clima y encuestas</SectionTitle>
            {clima && (
              <Link
                to="/dashboard/surveys"
                className="rounded-full border border-ciruela/30 px-2.5 py-0.5 text-xs font-medium hover:bg-celeste/30"
              >
                Fuente: {clima.rep.run.name} · {clima.rep.responses} respuestas
              </Link>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {clima &&
              [
                {
                  label: "Participación",
                  value: `${clima.rep.participation}%`,
                  hint: `${clima.rep.responses} de ${clima.rep.invited} personas`,
                },
                {
                  label: "Favorabilidad general",
                  value: `${clima.rep.overall.fav}%`,
                  hint: `${clima.rep.overall.unf}% desfavorable`,
                },
                {
                  label: "eNPS",
                  value: clima.rep.nps[0]
                    ? `${clima.rep.nps[0].score > 0 ? "+" : ""}${clima.rep.nps[0].score}`
                    : "—",
                  hint: clima.rep.nps[0]
                    ? `${clima.rep.nps[0].promoters}% promotores · ${clima.rep.nps[0].detractors}% detractores`
                    : "",
                },
                {
                  label: "Vs. edición anterior",
                  value: clima.rep.comparison
                    ? `${clima.rep.comparison.delta > 0 ? "+" : ""}${clima.rep.comparison.delta} pp`
                    : "—",
                  hint: clima.rep.comparison ? clima.rep.comparison.name : "Sin edición anterior",
                },
              ].map((k) => (
                <Card key={k.label} className="p-5">
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                  <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{k.hint}</p>
                </Card>
              ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <ChartCard
              title="Favorabilidad por área"
              subtitle="% de respuestas 4 o 5 · áreas con 5 respuestas o más"
              data={favByArea}
              filename="favorabilidad-area"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={favByArea} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      type="number"
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      domain={[0, 100]}
                      unit="%"
                    />
                    <YAxis
                      dataKey="area"
                      type="category"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      width={100}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" fill={VIOLET} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Evolución de favorabilidad"
              subtitle="Encuestas de clima y pulsos de toda la empresa"
              data={favEvolution}
              filename="favorabilidad-evolucion"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={favEvolution}>
                    <defs>
                      <linearGradient id="fav" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={TURQ} stopOpacity={0.4} />
                        <stop offset="100%" stopColor={TURQ} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="q" stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      domain={[0, 100]}
                      unit="%"
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area
                      type="linear"
                      dataKey="value"
                      name="Favorabilidad"
                      stroke={TURQ}
                      fill="url(#fav)"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Favorabilidad por dimensión"
              subtitle={clima?.rep.run.name}
              data={dimensions}
              filename="dimensiones"
              className="lg:col-span-2"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dimensions}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis
                      dataKey="dim"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                      domain={[0, 100]}
                      unit="%"
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="value" name="Favorable" radius={[6, 6, 0, 0]}>
                      {dimensions.map((d) => (
                        <Cell
                          key={d.dim}
                          fill={d.value >= 75 ? VIOLET : d.value >= 60 ? VIOLET_SOFT : ROSE}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <Card className="p-5 lg:col-span-2">
              <h3 className="font-semibold">Heatmap · áreas vs. dimensiones</h3>
              <p className="text-xs text-muted-foreground">
                Favorabilidad por área y dimensión. Lima: fortaleza (75%+) · celeste: atención
                (60–74%) · rosa: foco (&lt;60%).
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Área</th>
                      {heatmapDims.map((d) => (
                        <th key={d} className="py-2 px-2 font-medium">
                          {d}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {heatmap.map((row) => (
                      <tr key={row.area} className="border-t border-border">
                        <td className="py-2 pr-3 font-medium">{row.area}</td>
                        {row.scores.map((s, i) => (
                          <td key={i} className="py-2 px-2">
                            <div
                              className={cn(
                                "flex h-9 items-center justify-center rounded-md font-semibold",
                                heatClass(s),
                              )}
                            >
                              {s === null ? "—" : `${s}%`}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </section>
      )}

      <GoalsDialog open={goalsOpen} onOpenChange={setGoalsOpen} goals={goals} onSave={saveGoals} />
      <DownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        data={a}
        period={{ from: from ? isoOf(from) : "", to: to ? isoOf(to) : "", area }}
      />
    </div>
  );
}

// ---------- Download dialog ----------
function DownloadDialog({
  open,
  onOpenChange,
  data,
  period,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  data: ReturnType<typeof analyticsModel>;
  period: { from: string; to: string; area: string };
}) {
  const [fmtType, setFmtType] = useState<"pdf" | "csv">("pdf");
  const fmt = (d: string) => d.split("-").reverse().join("/");

  const downloadCsv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows: (string | number)[][] = [
      ["Resumen de Analytics · HUMA"],
      ["Período", `${fmt(period.from)} – ${fmt(period.to)}`],
      ["Área", period.area === "all" ? "Todas" : period.area],
      [],
      ["Indicador", "Valor", "Variación vs período/mes anterior", "Variación vs año anterior"],
      ...data.kpis.map((k) => [
        k.label,
        k.value,
        `${k.monthly}${DELTA_UNIT[k.key]}`,
        `${k.yearly}${DELTA_UNIT[k.key]}`,
      ]),
      [],
      [
        `Evolución mensual ${data.year}`,
        "Ingresos",
        "Bajas",
        "Nómina a fin de mes",
        "Ingresos año anterior",
        "Bajas año anterior",
      ],
      ...data.monthly.map((m) => [m.month, m.hires, m.exits, m.payroll, m.hiresPrev, m.exitsPrev]),
      [],
      ["Bajas por área", "Bajas", "Rotación anualizada %"],
      ...data.exitsByAreaDetail.map((x) => [x.area, x.exits, x.rate]),
      [],
      ["Motivos de salida", "Cantidad"],
      ...data.exitReasons.map((x) => [x.name, x.value]),
      [],
      ["Nómina por área", "Personas"],
      ...data.byArea.map((x) => [x.name, x.value]),
      [],
      ["Insights"],
      ...data.smartInsights.map((t) => [t]),
    ];
    const csv = rows.map((r) => r.map(q).join(",")).join("\r\n");
    downloadBlob(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
      `huma-analytics-${period.from}-a-${period.to}.csv`,
    );
    toast.success("Resumen descargado en CSV");
  };
  const printPdf = () => {
    onOpenChange(false);
    // Se imprime la página de Analytics completa; el navegador permite guardarla como PDF.
    setTimeout(() => {
      toast.info('Elegí "Guardar como PDF" en la ventana de impresión.');
      window.print();
    }, 300);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Descargar resumen completo</DialogTitle>
          <DialogDescription>
            Período {fmt(period.from)} – {fmt(period.to)} ·{" "}
            {period.area === "all" ? "todas las áreas" : period.area}. Para cambiarlo, usá los
            filtros de arriba.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label className="text-xs">Formato de descarga</Label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "pdf", label: "PDF", hint: "La página con todos los gráficos" },
                {
                  id: "csv",
                  label: "CSV / Excel",
                  hint: "Indicadores, evolución mensual y tablas",
                },
              ] as const
            ).map((o) => {
              const active = fmtType === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setFmtType(o.id)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-sm transition-all",
                    active
                      ? "border-transparent bg-ciruela text-crema"
                      : "border-border hover:border-primary/40",
                  )}
                >
                  <span className="font-semibold">{o.label}</span>
                  <span
                    className={cn(
                      "block text-xs",
                      active ? "text-crema/80" : "text-muted-foreground",
                    )}
                  >
                    {o.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => (fmtType === "csv" ? downloadCsv() : printPdf())}
            className="gap-2"
          >
            <Download className="h-4 w-4" /> Descargar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Metas ----------
function GoalsDialog({
  open,
  onOpenChange,
  goals,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goals: Goals;
  onSave: (g: Goals) => void;
}) {
  const [draft, setDraft] = useState<Goals>(goals);
  useEffect(() => {
    if (open) setDraft(goals);
  }, [open, goals]);
  const fields: { key: keyof Goals; label: string; hint: string }[] = [
    {
      key: "turnover",
      label: "Rotación anualizada máxima (%)",
      hint: "Bajas / nómina promedio, llevada a 12 meses.",
    },
    {
      key: "early",
      label: "Bajas antes de 6 meses, máximo (% de las bajas)",
      hint: "Señal de problemas de selección u onboarding.",
    },
    {
      key: "onb",
      label: "Onboarding completado, mínimo (%)",
      hint: "Ingresos del período que terminaron su onboarding.",
    },
    {
      key: "fav",
      label: "Favorabilidad de clima, mínima (%)",
      hint: "Respuestas 4 o 5 en la última encuesta de clima.",
    },
    { key: "enps", label: "eNPS mínimo", hint: "De −100 a +100." },
    {
      key: "costPerExit",
      label: "Costo de reemplazar a una persona (USD)",
      hint: "Búsqueda, selección, onboarding y tiempo hasta ser productiva.",
    },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Metas y supuestos</DialogTitle>
          <DialogDescription>
            Se usan para las alertas, el estado de cada indicador y el costo de la rotación.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {fields.map((fl) => (
            <div key={fl.key} className="grid gap-1 sm:grid-cols-[1fr_120px] sm:items-center">
              <div>
                <Label htmlFor={`goal-${fl.key}`} className="text-sm">
                  {fl.label}
                </Label>
                <p className="text-xs text-muted-foreground">{fl.hint}</p>
              </div>
              <Input
                id={`goal-${fl.key}`}
                type="number"
                value={draft[fl.key]}
                onChange={(e) => setDraft({ ...draft, [fl.key]: Number(e.target.value) })}
              />
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => setDraft(DEFAULT_GOALS)}>
            Restaurar valores sugeridos
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button onClick={() => onSave(draft)}>Guardar</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
