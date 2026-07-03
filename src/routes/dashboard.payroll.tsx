import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Users, UserMinus, History, Cake, Award, TrendingUp, TrendingDown, Search,
} from "lucide-react";
import { employees, exits, type Employee, type Exit } from "@/lib/sample-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/payroll")({ component: Payroll });

const VIOLET = "#6e1b87";
const TURQ = "#17afb7";

type Tab = "actuales" | "bajas" | "historial";

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function monthOf(iso: string) {
  return Number(iso.split("-")[1]);
}

function KpiCard({ icon: Icon, label, value, sub, tone = "violet" }: any) {
  const bg = tone === "turq" ? "#e6f6f7" : tone === "coral" ? "#fbe2e8" : "#ebdcf5";
  const color = tone === "turq" ? TURQ : tone === "coral" ? "#c96a7e" : VIOLET;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg" style={{ background: bg, color }}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-xl font-bold tracking-tight">{value}</p>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

function EmployeesTable({ rows }: { rows: Employee[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Puesto</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>País</TableHead>
            <TableHead>Modalidad</TableHead>
            <TableHead>Ingreso</TableHead>
            <TableHead>Cumpleaños</TableHead>
            <TableHead>Líder directo</TableHead>
            <TableHead>Mail</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="font-medium">{e.name}</TableCell>
              <TableCell>{e.role}</TableCell>
              <TableCell>{e.dept}</TableCell>
              <TableCell>{e.country}</TableCell>
              <TableCell>
                <Badge variant="secondary" className="text-[11px]">{e.modality}</Badge>
              </TableCell>
              <TableCell>{fmtDate(e.joined)}</TableCell>
              <TableCell>{e.birthday.slice(5).split("-").reverse().join("/")}</TableCell>
              <TableCell>{e.lead}</TableCell>
              <TableCell className="text-primary">{e.email}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={9} className="text-center text-sm text-muted-foreground">Sin resultados</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function ExitsTable({ rows }: { rows: Exit[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>Fecha de ingreso</TableHead>
            <TableHead>Fecha de baja</TableHead>
            <TableHead>Antigüedad</TableHead>
            <TableHead>Motivo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((x) => (
            <TableRow key={x.id}>
              <TableCell className="font-medium">{x.name}</TableCell>
              <TableCell>{x.dept}</TableCell>
              <TableCell>{fmtDate(x.joined)}</TableCell>
              <TableCell>{fmtDate(x.exitDate)}</TableCell>
              <TableCell>{x.tenure}</TableCell>
              <TableCell>
                <Badge variant="secondary" className="text-[11px]">{x.reason}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function HistoryTable({ activos, bajas }: { activos: Employee[]; bajas: Exit[] }) {
  const rows = [
    ...activos.map((e) => ({ id: e.id, name: e.name, dept: e.dept, joined: e.joined, end: "—", status: "Activo" as const })),
    ...bajas.map((x) => ({ id: x.id, name: x.name, dept: x.dept, joined: x.joined, end: fmtDate(x.exitDate), status: "Baja" as const })),
  ].sort((a, b) => b.joined.localeCompare(a.joined));
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>Ingreso</TableHead>
            <TableHead>Fin</TableHead>
            <TableHead>Estado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{r.name}</TableCell>
              <TableCell>{r.dept}</TableCell>
              <TableCell>{fmtDate(r.joined)}</TableCell>
              <TableCell>{r.end}</TableCell>
              <TableCell>
                <Badge className={cn("text-[11px]", r.status === "Activo" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>
                  {r.status}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Payroll() {
  const [tab, setTab] = useState<Tab>("actuales");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState<string>("all");

  const activos = useMemo(
    () => employees.filter((e) => e.status !== "Baja"),
    [],
  );

  const areas = useMemo(
    () => Array.from(new Set(employees.map((e) => e.dept))).sort(),
    [],
  );

  const filteredActivos = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return activos.filter((e) => {
      const okQ = !needle || [e.name, e.role, e.dept, e.country, e.email].join(" ").toLowerCase().includes(needle);
      const okD = dept === "all" || e.dept === dept;
      return okQ && okD;
    });
  }, [activos, q, dept]);

  const currentMonth = 6; // junio (demo)
  const birthdaysThisMonth = activos.filter((e) => monthOf(e.birthday) === currentMonth).length;
  const anniversariesThisMonth = activos.filter((e) => monthOf(e.joined) === currentMonth).length;

  return (
    <div className="space-y-8">
      <h1 className="text-4xl font-black uppercase tracking-tight">NÓMINA</h1>

      {/* KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard icon={Users} label="Empleados activos" value={activos.length} />
        <KpiCard icon={History} label="Empleados históricos" value={activos.length + exits.length} tone="turq" />
        <KpiCard icon={UserMinus} label="Bajas totales" value={exits.length} tone="coral" />
        <KpiCard
          icon={TrendingUp}
          label="Nómina vs. mes anterior"
          value="+3"
          sub="crecimiento neto"
          tone="turq"
        />
        <KpiCard icon={Cake} label="Cumpleaños este mes" value={birthdaysThisMonth} />
        <KpiCard icon={Award} label="Aniversarios este mes" value={anniversariesThisMonth} tone="turq" />
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {([
          { key: "actuales", label: "Colaboradores actuales", Icon: Users, color: VIOLET },
          { key: "bajas", label: "Bajas", Icon: UserMinus, color: "#c96a7e" },
          { key: "historial", label: "Historial de empleados", Icon: History, color: TURQ },
        ] as { key: Tab; label: string; Icon: any; color: string }[]).map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-all",
                active ? "text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
              style={active ? { background: t.color } : undefined}
            >
              <t.Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "actuales" && (
        <>
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <div className="relative min-w-[260px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, área, país, mail…" className="pl-9" />
            </div>
            <Select value={dept} onValueChange={setDept}>
              <SelectTrigger className="w-[220px]"><SelectValue placeholder="Área" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las áreas</SelectItem>
                {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline">Exportar CSV</Button>
          </Card>
          <EmployeesTable rows={filteredActivos} />
        </>
      )}

      {tab === "bajas" && <ExitsTable rows={exits} />}

      {tab === "historial" && <HistoryTable activos={activos} bajas={exits} />}
    </div>
  );
}
