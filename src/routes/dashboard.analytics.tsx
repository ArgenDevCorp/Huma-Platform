import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  CalendarIcon, TrendingDown, TrendingUp, Users, UserMinus,
  Repeat, Clock, Hourglass, Sparkles,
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
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart,
  Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

export const Route = createFileRoute("/dashboard/analytics")({ component: Analytics });

// ---------- Mocked analytics data ----------
const kpiCards = [
  { key: "payroll", label: "Nómina actual", value: "286", unit: "personas", icon: Users, monthly: 2.1, yearly: 8.4 },
  { key: "exits", label: "Bajas", value: "12", unit: "del período", icon: UserMinus, monthly: -15, yearly: -20 },
  { key: "turnover", label: "Rotación", value: "8.4%", unit: "anual", icon: Repeat, monthly: -1.2, yearly: -3.6 },
  { key: "tenure", label: "Promedio de permanencia", value: "3.2 años", unit: "", icon: Clock, monthly: 0.4, yearly: 6.1 },
  { key: "toExit", label: "Promedio hasta la baja", value: "2.1 años", unit: "", icon: Hourglass, monthly: -2.4, yearly: -4.8 },
] as const;

const monthly = [
  { month: "Ene", hires: 8, exits: 3, hiresPrev: 6, exitsPrev: 5 },
  { month: "Feb", hires: 12, exits: 4, hiresPrev: 10, exitsPrev: 5 },
  { month: "Mar", hires: 15, exits: 5, hiresPrev: 9, exitsPrev: 6 },
  { month: "Abr", hires: 10, exits: 6, hiresPrev: 11, exitsPrev: 7 },
  { month: "May", hires: 18, exits: 4, hiresPrev: 12, exitsPrev: 6 },
  { month: "Jun", hires: 14, exits: 3, hiresPrev: 13, exitsPrev: 5 },
  { month: "Jul", hires: 20, exits: 5, hiresPrev: 14, exitsPrev: 7 },
  { month: "Ago", hires: 17, exits: 4, hiresPrev: 11, exitsPrev: 6 },
  { month: "Sep", hires: 13, exits: 2, hiresPrev: 10, exitsPrev: 4 },
  { month: "Oct", hires: 15, exits: 1, hiresPrev: 9, exitsPrev: 3 },
  { month: "Nov", hires: 12, exits: 0, hiresPrev: 8, exitsPrev: 2 },
  { month: "Dic", hires: 8, exits: 1, hiresPrev: 7, exitsPrev: 2 },
].map((d) => ({ ...d, turnover: +((d.exits / (d.hires + 30)) * 100).toFixed(1) }));

const exitsByArea = [
  { area: "Comercial", value: 18 },
  { area: "Marketing", value: 11 },
  { area: "Operaciones", value: 8 },
  { area: "RRHH", value: 5 },
  { area: "Ingeniería", value: 4 },
  { area: "Diseño", value: 2 },
];

const byArea = [
  { name: "Ingeniería", value: 86 },
  { name: "Comercial", value: 64 },
  { name: "Marketing", value: 38 },
  { name: "Operaciones", value: 42 },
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

const birthdaysByMonth = [
  { m: "Ene", v: 18 }, { m: "Feb", v: 22 }, { m: "Mar", v: 26 },
  { m: "Abr", v: 19 }, { m: "May", v: 24 }, { m: "Jun", v: 31 },
  { m: "Jul", v: 28 }, { m: "Ago", v: 21 }, { m: "Sep", v: 17 },
  { m: "Oct", v: 23 }, { m: "Nov", v: 25 }, { m: "Dic", v: 32 },
];

const tenureByArea = [
  { area: "Ingeniería", years: 3.8 },
  { area: "Comercial", years: 2.4 },
  { area: "Marketing", years: 1.9 },
  { area: "Operaciones", years: 4.2 },
  { area: "Diseño", years: 3.1 },
  { area: "RRHH", years: 4.6 },
];

const upcomingAnniversaries = [
  { name: "Ana Martínez", area: "Diseño", years: 3, date: "12 jun" },
  { name: "Lucas Pereira", area: "Ingeniería", years: 4, date: "20 jun" },
  { name: "Mateo Rivera", area: "Soporte", years: 5, date: "28 jun" },
  { name: "Priya Shah", area: "Marketing", years: 3, date: "5 jul" },
];

const autoInsights = [
  "El área Comercial concentra el 42% de las bajas del último año.",
  "La rotación disminuyó un 15% respecto al mes anterior.",
  "Marketing es el área con menor antigüedad promedio (1.9 años).",
  "Marzo es el mes con mayor cantidad de ingresos del período.",
  "El 46% de la nómina se concentra entre los 26 y 35 años.",
];

const PALETTE = ["#6e1b87", "#8d64c6", "#b89dd9", "#dbf4d6", "#d4e0cc", "#a3c79c"];

// ---------- UI helpers ----------
function DeltaPill({ value, suffix }: { value: number; suffix: string }) {
  const positive = value >= 0;
  const Icon = positive ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        positive ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700",
      )}
    >
      <Icon className="h-3 w-3" />
      {positive ? "+" : ""}
      {value}% {suffix}
    </span>
  );
}

function DateField({
  label, date, onChange,
}: { label: string; date?: Date; onChange: (d?: Date) => void }) {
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
    <div className="space-y-8">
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

      {/* Resumen general */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Resumen general</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {kpiCards.map((k) => (
            <Card key={k.key} className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                  <p className="mt-1 text-2xl font-bold tracking-tight">{k.value}</p>
                  {k.unit && <p className="text-xs text-muted-foreground">{k.unit}</p>}
                </div>
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <k.icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <DeltaPill value={k.monthly} suffix="vs mes ant." />
                <DeltaPill value={k.yearly} suffix="vs año ant." />
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Ingresos y bajas */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Ingresos y bajas</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-semibold">Ingresos por mes</h3>
            <p className="text-xs text-muted-foreground">Comparativa con el año anterior</p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="hiresPrev" name="Año anterior" fill="#d4e0cc" radius={[6,6,0,0]} />
                  <Bar dataKey="hires" name="Este año" fill="#6e1b87" radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold">Bajas por mes</h3>
            <p className="text-xs text-muted-foreground">Comparativa con el año anterior</p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="exitsPrev" name="Año anterior" fill="#d4e0cc" radius={[6,6,0,0]} />
                  <Bar dataKey="exits" name="Este año" fill="#b34d6b" radius={[6,6,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h3 className="font-semibold">Rotación</h3>
            <p className="text-xs text-muted-foreground">Ingresos, bajas y línea de rotación</p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthly}>
                  <defs>
                    <linearGradient id="rot" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6e1b87" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="#6e1b87" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis yAxisId="l" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis yAxisId="r" orientation="right" stroke="var(--muted-foreground)" fontSize={12} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="l" dataKey="hires" name="Ingresos" fill="#8d64c6" radius={[6,6,0,0]} />
                  <Bar yAxisId="l" dataKey="exits" name="Bajas" fill="#b34d6b" radius={[6,6,0,0]} />
                  <Area yAxisId="r" type="monotone" dataKey="turnover" name="Rotación %" stroke="#6e1b87" fill="url(#rot)" strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </section>

      {/* Bajas por área */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Bajas por área</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-1">
            <h3 className="font-semibold">Ranking</h3>
            <p className="text-xs text-muted-foreground">Áreas con más bajas</p>
            <ol className="mt-4 space-y-2">
              {exitsByArea.map((a, i) => (
                <li key={a.area} className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i+1}</span>
                    {a.area}
                  </span>
                  <span className="font-semibold">{a.value}</span>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="p-5 lg:col-span-2">
            <h3 className="font-semibold">Bajas por área</h3>
            <p className="text-xs text-muted-foreground">Total del período</p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={exitsByArea} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={12} width={100} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="value" fill="#8d64c6" radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      </section>

      {/* Nómina actual */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Composición actual de la nómina</h2>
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
        </div>
      </section>

      {/* Insights de personas */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Insights de personas</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <h3 className="font-semibold">Cumpleaños por mes</h3>
            <p className="text-xs text-muted-foreground">Distribución de cumpleaños en el año</p>
            <div className="mt-4 h-56">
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
          <Card className="p-5">
            <h3 className="font-semibold">Antigüedad promedio por área</h3>
            <p className="text-xs text-muted-foreground">En años</p>
            <div className="mt-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tenureByArea} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis dataKey="area" type="category" stroke="var(--muted-foreground)" fontSize={11} width={90} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="years" fill="#8d64c6" radius={[0,6,6,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-3">
            <h3 className="font-semibold">Próximos aniversarios laborales</h3>
            <p className="text-xs text-muted-foreground">Personas que cumplen años en la empresa próximamente</p>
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

      {/* Insights automáticos */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="text-lg font-semibold">Insights automáticos</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {autoInsights.map((t, i) => (
            <Card
              key={i}
              className="p-4"
              style={{
                background: "linear-gradient(135deg, rgba(141,100,198,0.08), rgba(219,244,214,0.18))",
              }}
            >
              <p className="text-sm leading-relaxed text-foreground/90">{t}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
