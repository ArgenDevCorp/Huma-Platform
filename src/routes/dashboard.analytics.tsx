import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  CalendarIcon, TrendingDown, TrendingUp, Users, UserMinus, UserPlus,
  Repeat, Clock, Hourglass, Sparkles, CheckCircle2, Activity, Cake, Award, Download,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart,
  Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ChartCard } from "@/components/chart-card";

export const Route = createFileRoute("/dashboard/analytics")({ head: () => humaHead("Analytics", "Métricas de rotación, clima laboral y satisfacción por área."), component: Analytics });

// ---------- Paleta del brief: ciruela, lima, rosa, lila y celeste (datos y UI) ----------
const VIOLET = "#3A1747";      // ciruela
const VIOLET_SOFT = "#CBB7FF"; // lila
const VIOLET_GHOST = "#EEE7FF";
const TURQ = "#A9C9EE";        // celeste
const TURQ_SOFT = "#D7F54A";   // lima
const TURQ_GHOST = "#EEFBC0";
const ROSE = "#FF9EC7";        // rosa

// ---------- Mocked data ----------
type Direction = "higherGood" | "lowerGood" | "neutral";

const kpiCards: {
  key: string; label: string; value: string; unit?: string;
  icon: typeof Users; monthly: number; yearly: number; dir: Direction;
}[] = [
  { key: "payroll", label: "Nómina actual", value: "286", unit: "personas", icon: Users, monthly: 2.1, yearly: 8.4, dir: "higherGood" },
  { key: "hires", label: "Ingresos", value: "42", unit: "del período", icon: UserPlus, monthly: 12, yearly: 18, dir: "higherGood" },
  { key: "exits", label: "Bajas", value: "12", unit: "del período", icon: UserMinus, monthly: -15, yearly: -20, dir: "lowerGood" },
  { key: "turnover", label: "Rotación", value: "8.4%", unit: "anualizada", icon: Repeat, monthly: -1.2, yearly: -3.6, dir: "lowerGood" },
  { key: "net", label: "Variación neta de nómina", value: "+30", unit: "personas", icon: Activity, monthly: 8, yearly: 14, dir: "higherGood" },
  { key: "tenure", label: "Antigüedad promedio", value: "3.2 años", icon: Clock, monthly: 0.4, yearly: 6.1, dir: "higherGood" },
  { key: "toExit", label: "Promedio hasta la baja", value: "2.1 años", icon: Hourglass, monthly: -2.4, yearly: -4.8, dir: "higherGood" },
  { key: "onb", label: "Finalización de onboarding", value: "78%", icon: CheckCircle2, monthly: 4.2, yearly: 9.8, dir: "higherGood" },
];

const monthly = [
  { month: "Ene", hires: 8, exits: 3, hiresPrev: 6, exitsPrev: 5, payroll: 260 },
  { month: "Feb", hires: 12, exits: 4, hiresPrev: 10, exitsPrev: 5, payroll: 268 },
  { month: "Mar", hires: 15, exits: 5, hiresPrev: 9, exitsPrev: 6, payroll: 278 },
  { month: "Abr", hires: 10, exits: 6, hiresPrev: 11, exitsPrev: 7, payroll: 282 },
  { month: "May", hires: 18, exits: 4, hiresPrev: 12, exitsPrev: 6, payroll: 296 },
  { month: "Jun", hires: 14, exits: 3, hiresPrev: 13, exitsPrev: 5, payroll: 307 },
  { month: "Jul", hires: 20, exits: 5, hiresPrev: 14, exitsPrev: 7, payroll: 322 },
  { month: "Ago", hires: 17, exits: 4, hiresPrev: 11, exitsPrev: 6, payroll: 335 },
  { month: "Sep", hires: 13, exits: 2, hiresPrev: 10, exitsPrev: 4, payroll: 346 },
  { month: "Oct", hires: 15, exits: 1, hiresPrev: 9, exitsPrev: 3, payroll: 360 },
  { month: "Nov", hires: 12, exits: 0, hiresPrev: 8, exitsPrev: 2, payroll: 372 },
  { month: "Dic", hires: 8, exits: 1, hiresPrev: 7, exitsPrev: 2, payroll: 379 },
].map((d) => ({ ...d, turnover: +((d.exits / (d.hires + 30)) * 100).toFixed(1) }));

const exitsByAreaDetail = [
  { area: "Comercial", exits: 18, rate: 14.2 },
  { area: "Marketing", exits: 11, rate: 11.5 },
  { area: "Operaciones", exits: 8, rate: 7.4 },
  { area: "RRHH", exits: 5, rate: 6.8 },
  { area: "Ingeniería", exits: 4, rate: 4.1 },
  { area: "Diseño", exits: 2, rate: 5.2 },
];

const exitsByTenure = [
  { range: "0-3 m", value: 14 },
  { range: "3-6 m", value: 9 },
  { range: "6-12 m", value: 7 },
  { range: "1-2 años", value: 4 },
  { range: "2+ años", value: 3 },
];

const tenureByArea = [
  { area: "RRHH", years: 4.6 },
  { area: "Operaciones", years: 4.2 },
  { area: "Ingeniería", years: 3.8 },
  { area: "Diseño", years: 3.1 },
  { area: "Comercial", years: 2.4 },
  { area: "Marketing", years: 1.9 },
];

const MONTHS6 = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep"];
const cumulativeTurnover = MONTHS6.map((month, i) => ({
  month, current: +(0.8 * (i + 1) + (i % 3) * 0.1).toFixed(1), prev: +(1.05 * (i + 1)).toFixed(1),
}));
const earlyTurnover = MONTHS6.map((month, i) => ({
  month, exits: [1, 2, 0, 1, 3, 1, 2, 1, 0][i], rate: [8, 14, 0, 7, 18, 6, 12, 7, 0][i],
}));
const turnoverByArea = [
  { name: "Ingeniería", value: 6.2 }, { name: "Ventas", value: 14.5 }, { name: "Diseño", value: 5.1 },
  { name: "Marketing", value: 9.3 }, { name: "Soporte", value: 12.8 }, { name: "Personas", value: 4.0 },
];
const turnoverByCountry = [
  { name: "Argentina", value: 9.1 }, { name: "México", value: 11.4 }, { name: "Chile", value: 7.2 },
  { name: "Colombia", value: 8.6 }, { name: "Uruguay", value: 5.3 }, { name: "Perú", value: 10.2 },
];
const exitTypes = [{ name: "Voluntarias", value: 8 }, { name: "Involuntarias", value: 4 }];
const exitReasons = [
  { name: "Mejor oferta", value: 4 }, { name: "Desarrollo profesional", value: 3 },
  { name: "Desempeño", value: 2 }, { name: "Reestructuración", value: 2 }, { name: "Motivos personales", value: 1 },
];
const hiresByYear = [
  { year: "2022", value: 38 }, { year: "2023", value: 51 }, { year: "2024", value: 64 },
  { year: "2025", value: 58 }, { year: "2026", value: 42 },
];
const byGender = [{ name: "Mujeres", value: 142 }, { name: "Hombres", value: 136 }, { name: "No binario / otro", value: 8 }];
const byModality = [{ name: "Híbrido", value: 151 }, { name: "Remoto", value: 82 }, { name: "Presencial", value: 53 }];

const byArea = [
  { name: "Ingeniería", value: 86 },
  { name: "Comercial", value: 64 },
  { name: "Operaciones", value: 42 },
  { name: "Marketing", value: 38 },
  { name: "Diseño", value: 24 },
  { name: "RRHH", value: 18 },
  { name: "Soporte", value: 14 },
];

const byCountry = [
  { name: "Argentina", value: 112 },
  { name: "España", value: 62 },
  { name: "México", value: 48 },
  { name: "Brasil", value: 34 },
  { name: "Otros", value: 30 },
];

const byAge = [
  { name: "18-25", value: 38 },
  { name: "26-35", value: 132 },
  { name: "36-45", value: 78 },
  { name: "46+", value: 38 },
];

const byTenureBuckets = [
  { name: "0-3 m", value: 28 },
  { name: "3-6 m", value: 36 },
  { name: "6-12 m", value: 52 },
  { name: "1-2 años", value: 74 },
  { name: "2+ años", value: 96 },
];

const birthdaysByMonth = [
  { m: "Ene", v: 18 }, { m: "Feb", v: 22 }, { m: "Mar", v: 26 },
  { m: "Abr", v: 19 }, { m: "May", v: 24 }, { m: "Jun", v: 31 },
  { m: "Jul", v: 28 }, { m: "Ago", v: 21 }, { m: "Sep", v: 17 },
  { m: "Oct", v: 23 }, { m: "Nov", v: 25 }, { m: "Dic", v: 32 },
];

const growthByArea = [
  { area: "Ingeniería", curr: 86, prev: 72 },
  { area: "Comercial", curr: 64, prev: 58 },
  { area: "Operaciones", curr: 42, prev: 38 },
  { area: "Marketing", curr: 38, prev: 30 },
  { area: "Diseño", curr: 24, prev: 22 },
  { area: "RRHH", curr: 18, prev: 16 },
];

const upcomingAnniversaries = [
  { name: "Ana Martínez", area: "Diseño", years: 3, date: "12 jun" },
  { name: "Lucas Pereira", area: "Ingeniería", years: 4, date: "20 jun" },
  { name: "Mateo Rivera", area: "Soporte", years: 5, date: "28 jun" },
  { name: "Priya Shah", area: "Marketing", years: 3, date: "5 jul" },
];

// Onboarding funnel (improved)
const onbKpis = [
  { label: "En onboarding", value: "24" },
  { label: "Iniciados", value: "42" },
  { label: "Completados", value: "33" },
  { label: "Tasa de finalización", value: "78%" },
];

const onbFunnel = [
  { name: "Ingreso registrado", value: 42 },
  { name: "Bienvenida enviada", value: 41 },
  { name: "Documentación completa", value: 38 },
  { name: "Kit enviado", value: 36 },
  { name: "Contrato firmado", value: 35 },
  { name: "Onboarding completado", value: 33 },
  { name: "Encuesta de primer mes respondida", value: 28 },
];

// Clima
const climaKpis = [
  { label: "Tasa de respuesta", value: "87%", delta: 3.2, dir: "higherGood" as Direction },
  { label: "Favorabilidad general", value: "82%", delta: 1.4, dir: "higherGood" as Direction },
  { label: "eNPS", value: "+38", delta: 4, dir: "higherGood" as Direction },
  { label: "vs. encuesta anterior", value: "+2.1 pts", delta: 2.1, dir: "higherGood" as Direction },
];

const favByArea = [
  { area: "Diseño", value: 88 },
  { area: "RRHH", value: 86 },
  { area: "Ingeniería", value: 84 },
  { area: "Operaciones", value: 80 },
  { area: "Marketing", value: 76 },
  { area: "Comercial", value: 68 },
];

const favEvolution = [
  { q: "T1 '24", value: 76 },
  { q: "T2 '24", value: 78 },
  { q: "T3 '24", value: 80 },
  { q: "T4 '24", value: 81 },
  { q: "T1 '25", value: 82 },
  { q: "T2 '25", value: 83 },
];

const dimensions = [
  { dim: "Liderazgo", value: 82 },
  { dim: "Claridad de objetivos", value: 79 },
  { dim: "Bienestar", value: 76 },
  { dim: "Comunicación", value: 74 },
  { dim: "Reconocimiento", value: 71 },
  { dim: "Pertenencia", value: 84 },
];

const heatmapDims = ["Liderazgo", "Claridad", "Bienestar", "Comunicación", "Reconocimiento", "Pertenencia"];
const heatmap = [
  { area: "Ingeniería", scores: [84, 82, 78, 76, 72, 86] },
  { area: "Comercial", scores: [68, 72, 70, 66, 64, 74] },
  { area: "Diseño", scores: [88, 84, 82, 80, 78, 90] },
  { area: "Marketing", scores: [76, 78, 74, 72, 70, 80] },
  { area: "Operaciones", scores: [80, 78, 76, 74, 72, 82] },
  { area: "RRHH", scores: [86, 84, 82, 80, 78, 88] },
];

const smartInsights = [
  "El área Comercial concentra el 38% de las bajas del último trimestre.",
  "La rotación de Marketing aumentó respecto al mes anterior.",
  "El 42% de las bajas ocurrió durante los primeros 90 días.",
  "La tasa de finalización de onboarding es del 78%.",
  "RRHH tiene el mayor puntaje de claridad de objetivos.",
  "Comercial presenta menor percepción de acompañamiento de liderazgo.",
];

const PALETTE = [VIOLET, VIOLET_SOFT, TURQ, TURQ_SOFT, VIOLET_GHOST, ROSE];

// ---------- Helpers ----------
function DeltaPill({ value, suffix, dir = "neutral" }: { value: number; suffix: string; dir?: Direction }) {
  const Icon = value >= 0 ? TrendingUp : TrendingDown;
  const good =
    dir === "neutral" ? value >= 0
    : dir === "higherGood" ? value >= 0
    : value <= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        good ? "bg-lima text-ciruela" : "bg-rosa text-ciruela",
      )}
      
    >
      <Icon className="h-3 w-3" />
      {value > 0 ? "+" : ""}{value}% {suffix}
    </span>
  );
}

function DateField({ label, date, onChange }: { label: string; date?: Date; onChange: (d?: Date) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" className={cn("w-[150px] justify-start text-left font-normal", !date && "text-muted-foreground")}>
            <CalendarIcon className="mr-2 h-4 w-4" />
            {date ? format(date, "dd MMM yyyy", { locale: es }) : "Elegir"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar mode="single" selected={date} onSelect={onChange} initialFocus className="p-3 pointer-events-auto" />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function SectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return <h2 id={id} className="text-lg font-semibold tracking-tight scroll-mt-24">{children}</h2>;
}

function heatColor(v: number) {
  const t = Math.max(0, Math.min(1, (v - 60) / 30));
  const alpha = 0.12 + t * 0.65;
  return `rgba(110, 27, 135, ${alpha.toFixed(2)})`;
}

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
              <div className="w-56 text-right text-sm font-medium text-foreground/80">{step.name}</div>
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
const SECTIONS = [
  { id: "all", label: "Todo" },
  { id: "summary", label: "Resumen general" },
  { id: "payroll", label: "Evolución de nómina" },
  { id: "turnover", label: "Rotación y permanencia" },
  { id: "exits", label: "Salidas" },
  { id: "hires", label: "Ingresos" },
  { id: "composition", label: "Composición de nómina" },
  { id: "onboarding", label: "Onboarding" },
  { id: "climate", label: "Clima y encuestas" },
  { id: "insights", label: "Insights inteligentes" },
] as const;

// ---------- Page ----------
function Analytics() {
  const [from, setFrom] = useState<Date | undefined>(new Date(new Date().getFullYear(), 0, 1));
  const [to, setTo] = useState<Date | undefined>(new Date());
  const [month, setMonth] = useState<string>("all");
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [area, setArea] = useState<string>("all");
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("all");
  const [downloadOpen, setDownloadOpen] = useState(false);

  const tooltipStyle = useMemo(() => ({
    background: "var(--popover)", border: "1px solid var(--border)",
    borderRadius: 8, fontSize: 12,
  }), []);

  const show = (id: string) => section === "all" || section === id;

  return (
    <div className="space-y-10">
      {/* Title + period */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>ANALYTICS</PageTitle>
        <div className="flex items-end gap-3">
          <DateField label="Desde" date={from} onChange={setFrom} />
          <DateField label="Hasta" date={to} onChange={setTo} />
        </div>
      </div>

      {/* Generic filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Mes</Label>
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-[150px]"><SelectValue placeholder="Todos" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"].map((m,i)=>(
                <SelectItem key={m} value={String(i+1)}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Año</Label>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[2023,2024,2025,2026].map((y)=>(<SelectItem key={y} value={String(y)}>{y}</SelectItem>))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Área</Label>
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las áreas</SelectItem>
              {byArea.map((a)=>(<SelectItem key={a.name} value={a.name}>{a.name}</SelectItem>))}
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

      {/* 1. Resumen general */}
      {show("summary") && (
      <section className="space-y-3">
        <SectionTitle id="summary">Resumen general</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((k) => (
            <Card key={k.key} className="p-5">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                  <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
                  {k.unit && <p className="text-xs text-muted-foreground">{k.unit}</p>}
                </div>
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <k.icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <DeltaPill value={k.monthly} suffix="vs mes ant." dir={k.dir} />
                <DeltaPill value={k.yearly} suffix="vs año ant." dir={k.dir} />
              </div>
            </Card>
          ))}
        </div>
      </section>
      )}

      {/* 2. Evolución de nómina */}
      {show("payroll") && (
      <section className="space-y-3">
        <SectionTitle id="payroll">Evolución de nómina</SectionTitle>
        <ChartCard
          title="Ingresos, bajas, rotación y nómina total"
          subtitle="Comparación con año anterior"
          data={monthly}
          filename="evolucion-nomina"
        >
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis yAxisId="l" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis yAxisId="r" orientation="right" stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="l" dataKey="hiresPrev" name="Ingresos año ant." fill={VIOLET_GHOST} radius={[6,6,0,0]} />
                <Bar yAxisId="l" dataKey="hires" name="Ingresos" fill={VIOLET} radius={[6,6,0,0]} />
                <Bar yAxisId="l" dataKey="exits" name="Bajas" fill={VIOLET_SOFT} radius={[6,6,0,0]} />
                <Line yAxisId="l" type="monotone" dataKey="payroll" name="Nómina total" stroke={TURQ} strokeWidth={2} dot={false} />
                <Line yAxisId="r" type="monotone" dataKey="turnover" name="Rotación %" stroke={TURQ_SOFT} strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </section>
      )}

      {/* 3. Rotación y permanencia */}
      {show("turnover") && (
      <section className="space-y-3">
        <SectionTitle id="turnover">Rotación y permanencia</SectionTitle>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ChartCard title="Bajas por área" subtitle="Cantidad y tasa de rotación (%)" data={exitsByAreaDetail} filename="bajas-por-area">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={exitsByAreaDetail} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={12} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="exits" name="Bajas" fill={VIOLET} radius={[0,6,6,0]} />
                  <Bar dataKey="rate" name="Rotación %" fill={TURQ} radius={[0,6,6,0]} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Bajas por antigüedad" subtitle="Detectar bajas tempranas" data={exitsByTenure} filename="bajas-por-antiguedad">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={exitsByTenure}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="range" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Bajas" fill={VIOLET} radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Promedio de permanencia por área" subtitle="En años" data={tenureByArea} filename="permanencia-area">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tenureByArea} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={11} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="years" fill={TURQ} radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Rotación acumulada anual" subtitle="% acumulado mes a mes vs. año anterior" data={cumulativeTurnover} filename="rotacion-acumulada">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cumulativeTurnover}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="prev" name="Año anterior" stroke={VIOLET_GHOST} fill={VIOLET_GHOST} fillOpacity={0.3} />
                  <Area type="monotone" dataKey="current" name="Año actual" stroke={VIOLET} fill={VIOLET} fillOpacity={0.25} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Rotación temprana" subtitle="Bajas antes de los 6 meses de antigüedad (%)" data={earlyTurnover} filename="rotacion-temprana">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={earlyTurnover}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis yAxisId="l" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis yAxisId="r" orientation="right" stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="l" dataKey="exits" name="Bajas < 6 meses" fill={TURQ} radius={[6,6,0,0]} />
                  <Line yAxisId="r" type="monotone" dataKey="rate" name="Rotación temprana %" stroke={VIOLET} strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Rotación por área" subtitle="Tasa anual (%)" data={turnoverByArea} filename="rotacion-area">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={turnoverByArea}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Rotación %" fill={VIOLET_SOFT} radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Rotación por país" subtitle="Tasa anual (%)" data={turnoverByCountry} filename="rotacion-pais">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={turnoverByCountry}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Rotación %" fill={TURQ} radius={[6,6,0,0]} />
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
          <ChartCard title="Tipo de salida" subtitle="Voluntarias vs. involuntarias" data={exitTypes} filename="tipo-salida">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Pie data={exitTypes} dataKey="value" nameKey="name" outerRadius={80} innerRadius={45} paddingAngle={2}>
                    {exitTypes.map((_, i) => (<Cell key={i} fill={PALETTE[i % PALETTE.length]} />))}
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
                  <YAxis dataKey="name" type="category" stroke="var(--muted-foreground)" fontSize={11} width={130} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Bajas" fill={VIOLET} radius={[0,6,6,0]} />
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
        <SectionTitle id="hires">Ingresos</SectionTitle>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ChartCard title="Ingresos por mes" subtitle="Año actual vs. año anterior" data={monthly} filename="ingresos-mes">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="hiresPrev" name="Año anterior" fill={VIOLET_GHOST} radius={[6,6,0,0]} />
                  <Bar dataKey="hires" name="Año actual" fill={VIOLET} radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <ChartCard title="Ingresos por año" data={hiresByYear} filename="ingresos-anio">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hiresByYear}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="year" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Ingresos" fill={TURQ} radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      </section>
      )}

      {/* 4. Composición actual */}
      {show("composition") && (
      <section className="space-y-3">
        <SectionTitle id="composition">Composición actual de la nómina</SectionTitle>
        <div className="grid gap-4 lg:grid-cols-3">
          {[
            { title: "Distribución por área", data: byArea, type: "pie" as const, file: "comp-area" },
            { title: "Distribución por nacionalidad", data: byCountry, type: "pie" as const, file: "comp-pais" },
            { title: "Distribución por rango etario", data: byAge, type: "bar" as const, file: "comp-edad" },
            { title: "Nómina por género", data: byGender, type: "pie" as const, file: "comp-genero" },
            { title: "Nómina por modalidad", data: byModality, type: "pie" as const, file: "comp-modalidad" },
          ].map((c) => (
            <ChartCard key={c.title} title={c.title} data={c.data} filename={c.file}>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  {c.type === "pie" ? (
                    <PieChart>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Pie data={c.data} dataKey="value" nameKey="name" outerRadius={80} innerRadius={45} paddingAngle={2}>
                        {c.data.map((_, i) => (<Cell key={i} fill={PALETTE[i % PALETTE.length]} />))}
                      </Pie>
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  ) : (
                    <BarChart data={c.data}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                      <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="value" fill={VIOLET} radius={[6,6,0,0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </ChartCard>
          ))}

          <ChartCard title="Distribución por antigüedad" data={byTenureBuckets} filename="comp-antiguedad">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byTenureBuckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill={TURQ} radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Cumpleaños por mes"
            data={birthdaysByMonth}
            filename="cumpleanos-mes"
            className="lg:col-span-2"
            headerExtra={<Cake className="h-4 w-4 text-primary" />}
          >
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={birthdaysByMonth}>
                  <defs>
                    <linearGradient id="bd" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={VIOLET_SOFT} stopOpacity={0.5} />
                      <stop offset="100%" stopColor={VIOLET_SOFT} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="m" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="v" stroke={VIOLET} fill="url(#bd)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Crecimiento de nómina por área"
            subtitle="Año actual vs. año anterior"
            data={growthByArea}
            filename="crecimiento-area"
            className="lg:col-span-3"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={growthByArea}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="area" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="prev" name="Año anterior" fill={TURQ_SOFT} radius={[6,6,0,0]} />
                  <Bar dataKey="curr" name="Actual" fill={VIOLET} radius={[6,6,0,0]} />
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
          subtitle="De ingreso a encuesta de primer mes respondida"
          data={onbFunnel}
          filename="embudo-onboarding"
        >
          <OnboardingFunnel data={onbFunnel} />
        </ChartCard>
      </section>
      )}

      {/* 6. Clima y experiencia */}
      {show("climate") && (
      <section className="space-y-3">
        <SectionTitle id="climate">Clima y encuestas</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {climaKpis.map((k) => (
            <Card key={k.label} className="p-5">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
              <div className="mt-3">
                <DeltaPill value={k.delta} suffix="vs anterior" dir={k.dir} />
              </div>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <ChartCard title="Favorabilidad por área" data={favByArea} filename="favorabilidad-area">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={favByArea} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} domain={[0,100]} unit="%" />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={11} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill={VIOLET} radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Evolución de favorabilidad" subtitle="Por trimestre" data={favEvolution} filename="favorabilidad-evolucion">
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
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} domain={[60, 100]} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="value" stroke={TURQ} fill="url(#fav)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard title="Puntajes por dimensión" data={dimensions} filename="dimensiones" className="lg:col-span-2">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dimensions}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="dim" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} domain={[0, 100]} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill={VIOLET_SOFT} radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <Card className="p-5 lg:col-span-2">
            <h3 className="font-semibold">Heatmap · áreas vs. dimensiones</h3>
            <p className="text-xs text-muted-foreground">Detectá rápidamente puntajes bajos por área</p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Área</th>
                    {heatmapDims.map((d) => (
                      <th key={d} className="py-2 px-2 font-medium">{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmap.map((row) => (
                    <tr key={row.area} className="border-t border-border">
                      <td className="py-2 pr-3 font-medium">{row.area}</td>
                      {row.scores.map((s, i) => (
                        <td key={i} className="py-2 px-2">
                          <div className="flex h-9 items-center justify-center rounded-md font-medium"
                               style={{ background: heatColor(s), color: s > 82 ? "white" : "var(--foreground)" }}>
                            {s}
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

      {/* 7. Insights inteligentes */}
      {show("insights") && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <SectionTitle id="insights">Insights inteligentes</SectionTitle>
          </div>
          <Button onClick={() => setDownloadOpen(true)} className="gap-2 uppercase tracking-wide" style={{ background: VIOLET }}>
            <Download className="h-4 w-4" /> Descargar resumen completo
          </Button>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {smartInsights.map((t, i) => (
            <Card
              key={i}
              className="p-4"
              style={{
                background: `linear-gradient(135deg, ${VIOLET_SOFT}1f, ${TURQ_SOFT}26)`,
              }}
            >
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p className="text-sm leading-relaxed text-foreground/90">{t}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>
      )}

      <DownloadDialog open={downloadOpen} onOpenChange={setDownloadOpen} />
    </div>
  );
}

// ---------- Download dialog ----------
function DownloadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [analysis, setAnalysis] = useState("period");
  const [fmtType, setFmtType] = useState("pdf");

  const handleDownload = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      period: { from, to },
      analysis,
      format: fmtType,
      includes: ["KPIs principales", "Gráficos seleccionados", "Insights automáticos", "Comparativas"],
    };
    const ext = fmtType === "csv" ? "csv" : fmtType === "image" ? "png.txt" : fmtType === "ppt" ? "pptx.txt" : "pdf.txt";
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `huma-resumen-analytics.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Descargar resumen completo</DialogTitle>
          <DialogDescription>Personalizá el período, análisis y formato del reporte.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Desde</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Hasta</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Tipo de análisis</Label>
            <Select value={analysis} onValueChange={setAnalysis}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="period">Solo período seleccionado</SelectItem>
                <SelectItem value="prevMonth">Comparar con mes anterior</SelectItem>
                <SelectItem value="prevYear">Comparar con mismo período del año anterior</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Formato de descarga</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: "pdf", label: "PDF" },
                { id: "image", label: "Imagen" },
                { id: "ppt", label: "Presentación" },
                { id: "csv", label: "CSV / Excel" },
              ].map((f) => {
                const active = fmtType === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => setFmtType(f.id)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm font-medium transition-all",
                      active ? "border-transparent text-white shadow-sm" : "border-border hover:border-primary/40",
                    )}
                    style={active ? { background: VIOLET } : undefined}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
            El reporte incluirá: KPIs principales, gráficos seleccionados, insights automáticos y comparativas.
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleDownload} className="gap-2" style={{ background: VIOLET }}>
            <Download className="h-4 w-4" /> Descargar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
