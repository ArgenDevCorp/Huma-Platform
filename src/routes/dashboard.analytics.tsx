import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { FiltersBar } from "@/components/filters-bar";
import {
  hiringTrend, retentionData, satisfactionTrend, heatmap, heatmapDims,
} from "@/lib/sample-data";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

export const Route = createFileRoute("/dashboard/analytics")({ component: Analytics });

function heatColor(v: number) {
  const t = Math.max(0, Math.min(1, (v - 3.5) / 1.5));
  const h = 25 + t * 130;
  return `oklch(0.88 0.12 ${h})`;
}

function Analytics() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analítica</h1>
        <p className="text-sm text-muted-foreground">Tendencias, retención y clima por área.</p>
      </div>
      <FiltersBar />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold">Cohorte de retención</h3>
          <p className="text-xs text-muted-foreground">% aún en la empresa tras N meses</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={retentionData}>
                <defs>
                  <linearGradient id="r1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis domain={[60, 100]} stroke="var(--muted-foreground)" fontSize={12} />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Area type="monotone" dataKey="retention" stroke="var(--chart-2)" fill="url(#r1)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold">Tendencia de ingresos</h3>
          <p className="text-xs text-muted-foreground">Nuevos ingresos mensuales</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hiringTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis stroke="var(--muted-foreground)" fontSize={12} />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Bar dataKey="hires" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h3 className="font-semibold">Tendencia de satisfacción</h3>
          <p className="text-xs text-muted-foreground">Promedio trimestral</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={satisfactionTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="quarter" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis domain={[3.5, 5]} stroke="var(--muted-foreground)" fontSize={12} />
                <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Line type="monotone" dataKey="score" stroke="var(--chart-3)" strokeWidth={3} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h3 className="font-semibold">Mapa de calor del clima</h3>
          <p className="text-xs text-muted-foreground">Puntaje promedio por equipo y dimensión</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-separate border-spacing-1 text-sm">
              <thead>
                <tr>
                  <th className="text-left text-xs font-medium text-muted-foreground">Equipo</th>
                  {heatmapDims.map((d) => (
                    <th key={d} className="text-xs font-medium text-muted-foreground">{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmap.map((row) => (
                  <tr key={row.dept}>
                    <td className="pr-3 text-sm font-medium">{row.dept}</td>
                    {row.scores.map((v, i) => (
                      <td key={i}>
                        <div
                          className="grid h-12 place-items-center rounded-md text-sm font-medium text-foreground/90"
                          style={{ background: heatColor(v) }}
                        >
                          {v.toFixed(1)}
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
    </div>
  );
}
