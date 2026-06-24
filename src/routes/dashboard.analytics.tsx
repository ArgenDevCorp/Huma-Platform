import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  CalendarIcon, TrendingDown, TrendingUp, Users, UserMinus, UserPlus,
  Repeat, Clock, Hourglass, Sparkles, CheckCircle2, Activity, Cake, Award,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Funnel,
  FunnelChart, LabelList, Legend, Line, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";

export const Route = createFileRoute("/dashboard/analytics")({ component: Analytics });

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

const cohortData = [
  { cohort: "Enero", m3: 96, m6: 88, m12: 82 },
  { cohort: "Febrero", m3: 94, m6: 86, m12: 80 },
  { cohort: "Marzo", m3: 92, m6: 84, m12: 78 },
  { cohort: "Abril", m3: 95, m6: 87, m12: 81 },
  { cohort: "Mayo", m3: 97, m6: 90, m12: 85 },
  { cohort: "Junio", m3: 93, m6: 85, m12: 79 },
];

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

// Onboarding
const onbKpis = [
  { label: "En onboarding", value: "24" },
  { label: "Iniciados", value: "42" },
  { label: "Completados", value: "33" },
  { label: "Tasa de finalización", value: "78%" },
  { label: "Tiempo prom. finalización", value: "14 días" },
  { label: "Tareas pendientes", value: "57" },
  { label: "Documentos pendientes", value: "18" },
];

const onbFunnel = [
  { name: "Ingreso", value: 42, fill: "#6e1b87" },
  { name: "Bienvenida enviada", value: 40, fill: "#7b3aa0" },
  { name: "Documentación completa", value: 36, fill: "#8d64c6" },
  { name: "Onboarding completado", value: 33, fill: "#a989d4" },
  { name: "Encuesta respondida", value: 28, fill: "#dbf4d6" },
];

const onbStages = [
  { stage: "Documentación", pending: 18 },
  { stage: "Configuración de cuenta", pending: 12 },
  { stage: "Capacitación inicial", pending: 9 },
  { stage: "1:1 con buddy", pending: 11 },
  { stage: "Encuesta de 30 días", pending: 7 },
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

const PALETTE = ["#6e1b87", "#8d64c6", "#b89dd9", "#dbf4d6", "#d4e0cc", "#a3c79c"];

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
        good ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700",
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

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-lg font-semibold tracking-tight">{children}</h2>;
}

function heatColor(v: number) {
  // 60 → soft, 90 → strong primary
  const t = Math.max(0, Math.min(1, (v - 60) / 30));
  const alpha = 0.12 + t * 0.65;
  return `rgba(110, 27, 135, ${alpha.toFixed(2)})`;
}

// ---------- Page ----------
function Analytics() {
  const [from, setFrom] = useState<Date | undefined>(new Date(new Date().getFullYear(), 0, 1));
  const [to, setTo] = useState<Date | undefined>(new Date());
  const [month, setMonth] = useState<string>("all");
  const [year, setYear] = useState<string>(String(new Date().getFullYear()));
  const [area, setArea] = useState<string>("all");

  const tooltipStyle = useMemo(() => ({
    background: "var(--popover)", border: "1px solid var(--border)",
    borderRadius: 8, fontSize: 12,
  }), []);

  return (
    <div className="space-y-10">
      {/* Title + period */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-black uppercase tracking-tight">Analytics</h1>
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

      {/* 1. Resumen general */}
      <section className="space-y-3">
        <SectionTitle>Resumen general</SectionTitle>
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

      {/* 2. Evolución de nómina */}
      <section className="space-y-3">
        <SectionTitle>Evolución de nómina</SectionTitle>
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">Ingresos, bajas, rotación y nómina total</h3>
              <p className="text-xs text-muted-foreground">Comparación con año anterior</p>
            </div>
          </div>
          <div className="mt-4 h-80">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis yAxisId="l" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis yAxisId="r" orientation="right" stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="l" dataKey="hiresPrev" name="Ingresos año ant." fill="#d4e0cc" radius={[6,6,0,0]} />
                <Bar yAxisId="l" dataKey="hires" name="Ingresos" fill="#6e1b87" radius={[6,6,0,0]} />
                <Bar yAxisId="l" dataKey="exits" name="Bajas" fill="#b34d6b" radius={[6,6,0,0]} />
                <Line yAxisId="l" type="monotone" dataKey="payroll" name="Nómina total" stroke="#8d64c6" strokeWidth={2} dot={false} />
                <Line yAxisId="r" type="monotone" dataKey="turnover" name="Rotación %" stroke="#3a8a3f" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </section>

      {/* 3. Rotación y permanencia */}
      <section className="space-y-3">
        <SectionTitle>Rotación y permanencia</SectionTitle>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-semibold">Bajas por área</h3>
            <p className="text-xs text-muted-foreground">Cantidad y tasa de rotación (%)</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={exitsByAreaDetail} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={12} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="exits" name="Bajas" fill="#8d64c6" radius={[0,6,6,0]} />
                  <Bar dataKey="rate" name="Rotación %" fill="#dbf4d6" radius={[0,6,6,0]} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold">Bajas por antigüedad</h3>
            <p className="text-xs text-muted-foreground">Detectar bajas tempranas</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={exitsByTenure}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="range" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" name="Bajas" fill="#6e1b87" radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold">Promedio de permanencia por área</h3>
            <p className="text-xs text-muted-foreground">En años</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tenureByArea} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={11} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="years" fill="#8d64c6" radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold">Cohorte de ingresos</h3>
            <p className="text-xs text-muted-foreground">% activos a 3, 6 y 12 meses según mes de ingreso</p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Cohorte</th>
                    <th className="py-2 px-3 font-medium">3 m</th>
                    <th className="py-2 px-3 font-medium">6 m</th>
                    <th className="py-2 px-3 font-medium">12 m</th>
                  </tr>
                </thead>
                <tbody>
                  {cohortData.map((c) => (
                    <tr key={c.cohort} className="border-t border-border">
                      <td className="py-2 pr-3 font-medium">{c.cohort}</td>
                      {[c.m3, c.m6, c.m12].map((v, i) => (
                        <td key={i} className="py-2 px-3">
                          <div className="inline-flex w-16 justify-center rounded-md px-2 py-1 text-xs font-medium"
                               style={{ background: heatColor(v), color: v > 82 ? "white" : "var(--foreground)" }}>
                            {v}%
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

      {/* 4. Composición actual */}
      <section className="space-y-3">
        <SectionTitle>Composición actual de la nómina</SectionTitle>
        <div className="grid gap-4 lg:grid-cols-3">
          {[
            { title: "Distribución por área", data: byArea, type: "pie" as const },
            { title: "Distribución por nacionalidad", data: byCountry, type: "pie" as const },
            { title: "Distribución por rango etario", data: byAge, type: "bar" as const },
          ].map((c) => (
            <Card key={c.title} className="p-5">
              <h3 className="font-semibold">{c.title}</h3>
              <div className="mt-4 h-64">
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
                      <Bar dataKey="value" fill="#6e1b87" radius={[6,6,0,0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </Card>
          ))}

          <Card className="p-5">
            <h3 className="font-semibold">Distribución por antigüedad</h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byTenureBuckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill="#8d64c6" radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <div className="flex items-center gap-2">
              <Cake className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Cumpleaños por mes</h3>
            </div>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={birthdaysByMonth}>
                  <defs>
                    <linearGradient id="bd" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8d64c6" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="#8d64c6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="m" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="v" stroke="#6e1b87" fill="url(#bd)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-3">
            <h3 className="font-semibold">Crecimiento de nómina por área</h3>
            <p className="text-xs text-muted-foreground">Año actual vs. año anterior</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={growthByArea}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="area" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="prev" name="Año anterior" fill="#d4e0cc" radius={[6,6,0,0]} />
                  <Bar dataKey="curr" name="Actual" fill="#6e1b87" radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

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

      {/* 5. Onboarding */}
      <section className="space-y-3">
        <SectionTitle>Onboarding</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {onbKpis.map((k) => (
            <Card key={k.label} className="p-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-1 text-xl font-bold tracking-tight">{k.value}</p>
            </Card>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-semibold">Embudo de onboarding</h3>
            <p className="text-xs text-muted-foreground">De ingreso a encuesta respondida</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <FunnelChart>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Funnel dataKey="value" data={onbFunnel} isAnimationActive>
                    <LabelList position="right" fill="var(--foreground)" stroke="none" dataKey="name" fontSize={12} />
                    <LabelList position="center" fill="white" stroke="none" dataKey="value" fontSize={12} />
                  </Funnel>
                </FunnelChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold">Etapas con más tareas pendientes</h3>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={onbStages} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="stage" type="category" stroke="var(--muted-foreground)" fontSize={11} width={150} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="pending" name="Pendientes" fill="#8d64c6" radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </section>

      {/* 6. Clima y experiencia */}
      <section className="space-y-3">
        <SectionTitle>Clima y experiencia</SectionTitle>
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

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-semibold">Favorabilidad por área</h3>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={favByArea} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} domain={[0,100]} unit="%" />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={11} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill="#6e1b87" radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold">Evolución de favorabilidad</h3>
            <p className="text-xs text-muted-foreground">Por trimestre</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={favEvolution}>
                  <defs>
                    <linearGradient id="fav" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6e1b87" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#6e1b87" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="q" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} domain={[60, 100]} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="value" stroke="#6e1b87" fill="url(#fav)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h3 className="font-semibold">Puntajes por dimensión</h3>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dimensions}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="dim" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} domain={[0, 100]} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill="#8d64c6" radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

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

      {/* 7. Insights inteligentes */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <SectionTitle>Insights inteligentes</SectionTitle>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {smartInsights.map((t, i) => (
            <Card
              key={i}
              className="p-4"
              style={{
                background: "linear-gradient(135deg, rgba(141,100,198,0.08), rgba(219,244,214,0.18))",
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
    </div>
  );
}
