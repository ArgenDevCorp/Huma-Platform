import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { surveys, surveyInsights, surveyThermometers, satisfactionTrend } from "@/lib/sample-data";
import {
  Plus, ShieldCheck, Sparkles, TrendingUp, AlertTriangle, Minus,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";

export const Route = createFileRoute("/dashboard/surveys")({ component: Surveys });

function Thermometer({ label, value }: { label: string; value: number }) {
  // hue from warning (red-ish) at low to success at high
  const hue = 0 + (value / 100) * 145;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{value}%</span>
      </div>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${value}%`, background: `linear-gradient(90deg, oklch(0.85 0.12 ${hue}), oklch(0.78 0.14 ${hue + 20}))` }}
        />
      </div>
    </div>
  );
}

function InsightIcon({ type }: { type: string }) {
  if (type === "positive") return <TrendingUp className="h-4 w-4 text-success-foreground" />;
  if (type === "warning") return <AlertTriangle className="h-4 w-4 text-warning-foreground" />;
  return <Minus className="h-4 w-4 text-muted-foreground" />;
}

function IntelligentSummary() {
  const dist = [
    { name: "Muy satisfecho", v: 42 },
    { name: "Satisfecho", v: 28 },
    { name: "Neutral", v: 18 },
    { name: "Insatisfecho", v: 9 },
    { name: "Muy insatisfecho", v: 3 },
  ];
  return (
    <Card className="overflow-hidden p-0">
      <div className="bg-gradient-to-br from-primary/10 via-accent/40 to-warning/20 p-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-semibold">Resumen inteligente</h3>
            <p className="text-xs text-muted-foreground">Generado a partir de tus últimas encuestas</p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Insights destacados</p>
          <ul className="space-y-2">
            {surveyInsights.map((i, idx) => (
              <li key={idx} className="flex items-start gap-3 rounded-lg border border-border bg-card p-3">
                <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${
                  i.type === "positive" ? "bg-success/40" :
                  i.type === "warning" ? "bg-warning/50" : "bg-muted"
                }`}>
                  <InsightIcon type={i.type} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{i.text}</p>
                </div>
                <Badge variant="secondary">{i.metric}</Badge>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Distribución de satisfacción</p>
          <div className="mt-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist} layout="vertical" margin={{ left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" stroke="var(--muted-foreground)" fontSize={11} width={110} />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Bar dataKey="v" fill="var(--chart-1)" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-6 border-t border-border p-5 lg:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Termómetros del equipo</p>
          <div className="mt-3 space-y-3">
            {surveyThermometers.map((t) => <Thermometer key={t.label} {...t} />)}
          </div>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tendencia de satisfacción</p>
          <div className="mt-3 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={satisfactionTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="quarter" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis domain={[3.5, 5]} stroke="var(--muted-foreground)" fontSize={12} />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Line type="monotone" dataKey="score" stroke="var(--chart-1)" strokeWidth={3} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Surveys() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Encuestas</h1>
          <p className="text-sm text-muted-foreground">Pulse, trimestrales, onboarding y feedback anónimo en un solo lugar.</p>
        </div>
        <Button><Plus className="mr-2 h-4 w-4" /> Nueva encuesta</Button>
      </div>

      <IntelligentSummary />

      <Tabs defaultValue="all">
        <TabsList>
          <TabsTrigger value="all">Todas</TabsTrigger>
          <TabsTrigger value="pulse">Pulse</TabsTrigger>
          <TabsTrigger value="quarterly">Trimestrales</TabsTrigger>
          <TabsTrigger value="onboarding">Onboarding</TabsTrigger>
          <TabsTrigger value="anon">Anónimas</TabsTrigger>
        </TabsList>
        <TabsContent value="all" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {surveys.map((s) => {
              const pct = Math.round((s.responses / s.total) * 100);
              return (
                <Card key={s.id} className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <Badge variant="secondary" className="mb-2">{s.type}</Badge>
                      <h3 className="font-semibold">{s.name}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">{s.responses} de {s.total} respuestas</p>
                    </div>
                    <Badge className={s.status === "Activa" ? "bg-success text-success-foreground" : ""} variant={s.status === "Activa" ? "default" : "secondary"}>
                      {s.status}
                    </Badge>
                  </div>
                  <Progress value={pct} className="mt-4" />
                  <div className="mt-4 flex items-center justify-between">
                    {s.type === "Anónima" ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <ShieldCheck className="h-3 w-3 text-primary" /> Identidades encriptadas
                      </span>
                    ) : <span className="text-xs text-muted-foreground">Completitud {pct}%</span>}
                    <Button variant="ghost" size="sm">Ver resultados →</Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </TabsContent>
        {["pulse", "quarterly", "onboarding", "anon"].map((t) => (
          <TabsContent key={t} value={t} className="mt-4">
            <Card className="p-8 text-center text-sm text-muted-foreground">Vista filtrada de encuestas de tipo {t}.</Card>
          </TabsContent>
        ))}
      </Tabs>

      <Card className="p-5">
        <h3 className="font-semibold">Feedback anónimo reciente</h3>
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Tema</TableHead>
              <TableHead>Mensaje</TableHead>
              <TableHead>Sentimiento</TableHead>
              <TableHead>Recibido</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[
              { t: "Bienestar", s: "Me encantaría tener más flexibilidad en los días de remoto.", n: "Neutral", d: "hace 2h" },
              { t: "Crecimiento", s: "Las conversaciones sobre carrera están siendo muy útiles.", n: "Positivo", d: "ayer" },
              { t: "Liderazgo", s: "A veces se cancelan los 1:1, me gustaría más consistencia.", n: "Negativo", d: "hace 2 días" },
            ].map((r, i) => (
              <TableRow key={i}>
                <TableCell><Badge variant="secondary">{r.t}</Badge></TableCell>
                <TableCell className="max-w-md text-muted-foreground">"{r.s}"</TableCell>
                <TableCell>
                  <Badge className={
                    r.n === "Positivo" ? "bg-success text-success-foreground" :
                    r.n === "Negativo" ? "bg-destructive text-destructive-foreground" : ""
                  } variant={r.n === "Neutral" ? "secondary" : "default"}>{r.n}</Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{r.d}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
