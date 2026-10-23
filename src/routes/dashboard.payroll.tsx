import { NewHireWizard } from "@/components/new-hire-wizard";
import type { AddedPerson } from "@/lib/people-store";
import type { Employee } from "@/lib/sample-data";
import { createFileRoute } from "@tanstack/react-router";
import { PageTitle } from "@/components/page-title";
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
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Users, UserMinus, History, TrendingUp, Search, Download,
  Plus, Rocket, UserX, CalendarClock, RotateCcw, Undo2,
} from "lucide-react";
import {
  employees, exits, exitExtras, personalEmails, upcomingHires,
  type Employee, type Exit,
} from "@/lib/sample-data";
import { ActionButton } from "@/components/action-button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { peopleStore, usePeopleStore } from "@/lib/people-store";

import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard/payroll")({ component: Payroll });

const VIOLET = "#6e1b87";
const TURQ = "#17afb7";
const CORAL = "#c96a7e";

type Tab = "actuales" | "proximos" | "bajas" | "historial";

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function KpiCard({ icon: Icon, label, value, sub, tone = "violet" }: any) {
  const bg = tone === "turq" ? "#e6f6f7" : tone === "coral" ? "#fbe2e8" : "#ebdcf5";
  const color = tone === "turq" ? TURQ : tone === "coral" ? CORAL : VIOLET;
  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-xl" style={{ background: bg, color }}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="text-2xl font-black tracking-tight">{value}</p>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

type Filters = { q: string; dept: string; role: string; country: string; modality: string };
const defaultFilters: Filters = { q: "", dept: "all", role: "all", country: "all", modality: "all" };

function FiltersBar({
  filters, onChange, areas, roles, countries, onExport,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  areas: string[];
  roles: string[];
  countries: string[];
  onExport: () => void;
}) {
  const activeCount = (Object.keys(defaultFilters) as (keyof Filters)[]).filter((k) => filters[k] !== defaultFilters[k]).length;
  const ring = (k: keyof Filters) => (filters[k] !== defaultFilters[k] ? "border-primary ring-1 ring-primary/40" : "");
  return (
    <Card className="flex flex-wrap items-center gap-3 p-4">
      <div className="relative min-w-[240px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filters.q}
          onChange={(e) => onChange({ ...filters, q: e.target.value })}
          placeholder="Buscar por nombre, apellido, área, puesto, país, modalidad o mail…"
          className="pl-9"
        />
      </div>
      <Select value={filters.dept} onValueChange={(v) => onChange({ ...filters, dept: v })}>
        <SelectTrigger className={`w-[170px] ${ring("dept")}`}><SelectValue placeholder="Área" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todas las áreas</SelectItem>
          {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filters.role} onValueChange={(v) => onChange({ ...filters, role: v })}>
        <SelectTrigger className={`w-[180px] ${ring("role")}`}><SelectValue placeholder="Puesto" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos los puestos</SelectItem>
          {roles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filters.country} onValueChange={(v) => onChange({ ...filters, country: v })}>
        <SelectTrigger className={`w-[170px] ${ring("country")}`}><SelectValue placeholder="País" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos los países</SelectItem>
          {countries.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={filters.modality} onValueChange={(v) => onChange({ ...filters, modality: v })}>
        <SelectTrigger className={`w-[150px] ${ring("modality")}`}><SelectValue placeholder="Modalidad" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todas</SelectItem>
          <SelectItem value="Presencial">Presencial</SelectItem>
          <SelectItem value="Híbrido">Híbrido</SelectItem>
          <SelectItem value="Remoto">Remoto</SelectItem>
        </SelectContent>
      </Select>
      {activeCount > 0 && (
        <Button variant="ghost" onClick={() => onChange(defaultFilters)} className="gap-1.5 text-primary">
          <X className="h-4 w-4" /> Limpiar filtros
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">{activeCount}</span>
        </Button>
      )}
      <Button variant="outline" onClick={onExport} className="gap-1.5">
        <Download className="h-4 w-4" /> Descargar CSV
      </Button>
    </Card>
  );
}

function applyEmployeeFilters(rows: Employee[], f: Filters) {
  const q = f.q.trim().toLowerCase();
  return rows.filter((e) => {
    const hay = [e.name, e.role, e.dept, e.country, e.modality, e.email, e.lead].join(" ").toLowerCase();
    const okQ = !q || hay.includes(q);
    const okD = f.dept === "all" || e.dept === f.dept;
    const okR = f.role === "all" || e.role === f.role;
    const okC = f.country === "all" || e.country === f.country;
    const okM = f.modality === "all" || e.modality === f.modality;
    return okQ && okD && okR && okC && okM;
  });
}

// For Exits/History we lack native country/modality — use lead employee mapping
const employeeIndex: Record<string, Employee> = Object.fromEntries(employees.map((e) => [e.id, e]));
function exitCountry(x: Exit) { return employeeIndex[x.id]?.country ?? "—"; }
function exitModality(x: Exit) { return employeeIndex[x.id]?.modality ?? "Remoto"; }

function exitRole(x: Exit) { return exitExtras[x.id]?.position ?? "—"; }
function exitEmail(x: Exit) { return exitExtras[x.id]?.email ?? ""; }

function applyExitFilters(rows: Exit[], f: Filters) {
  const q = f.q.trim().toLowerCase();
  return rows.filter((x) => {
    const hay = [x.name, x.dept, x.reason, exitRole(x), exitCountry(x), exitModality(x), exitEmail(x)].join(" ").toLowerCase();
    const okQ = !q || hay.includes(q);
    const okD = f.dept === "all" || x.dept === f.dept;
    const okR = f.role === "all" || exitRole(x) === f.role;
    const okC = f.country === "all" || exitCountry(x) === f.country;
    const okM = f.modality === "all" || exitModality(x) === f.modality;
    return okQ && okD && okR && okC && okM;
  });
}

function EmployeesTable({
  rows, onOnboard, onOffboard,
}: {
  rows: Employee[];
  onOnboard?: (name: string) => void;
  onOffboard?: (name: string) => void;
}) {
  const showActions = !!(onOnboard || onOffboard);
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Puesto</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>País de residencia</TableHead>
            <TableHead>Modalidad</TableHead>
            <TableHead>Ingreso</TableHead>
            <TableHead>Fecha de nacimiento</TableHead>
            <TableHead>Líder directo</TableHead>
            <TableHead>Mail</TableHead>
            {showActions && <TableHead className="text-right">Acciones</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="font-medium">{e.name}</TableCell>
              <TableCell>{e.role}</TableCell>
              <TableCell>{e.dept}</TableCell>
              <TableCell>{e.country}</TableCell>
              <TableCell><Badge variant="secondary" className="text-[11px]">{e.modality}</Badge></TableCell>
              <TableCell>{fmtDate(e.joined)}</TableCell>
              <TableCell>{fmtDate(e.birthday)}</TableCell>
              <TableCell>{e.lead}</TableCell>
              <TableCell className="text-primary">{e.email}</TableCell>
              {showActions && (
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {onOnboard && (
                      <ActionButton icon={Rocket} tone="go" compact
                        label="Iniciar onboarding" onClick={() => onOnboard(e.name)} />
                    )}
                    {onOffboard && (
                      <ActionButton icon={UserX} tone="stop" compact
                        label="Dar de baja" onClick={() => onOffboard(e.name)} />
                    )}
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={showActions ? 10 : 9} className="text-center text-sm text-muted-foreground">Sin resultados</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function ExitsTable({ rows, onCancel }: { rows: Exit[]; onCancel?: (name: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Puesto</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>Fecha de ingreso</TableHead>
            <TableHead>Fecha de egreso</TableHead>
            <TableHead>Antigüedad</TableHead>
            <TableHead>Mail personal</TableHead>
            <TableHead>Motivo</TableHead>
            {onCancel && <TableHead className="text-right">Acciones</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((x) => {
            const extra = exitExtras[x.id];
            return (
              <TableRow key={x.id}>
                <TableCell className="font-medium">{x.name}</TableCell>
                <TableCell>{extra?.position ?? "—"}</TableCell>
                <TableCell>{x.dept}</TableCell>
                <TableCell>{fmtDate(x.joined)}</TableCell>
                <TableCell>{fmtDate(x.exitDate)}</TableCell>
                <TableCell>{x.tenure}</TableCell>
                <TableCell className="text-primary">{extra?.personalEmail ?? "—"}</TableCell>
                <TableCell><Badge variant="secondary" className="text-[11px]">{x.reason}</Badge></TableCell>
                {onCancel && (
                  <TableCell>
                    <div className="flex justify-end">
                      <ActionButton icon={Undo2} tone="neutral" compact
                        label="Cancelar baja" onClick={() => onCancel(x.name)} />
                    </div>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={onCancel ? 9 : 8} className="text-center text-sm text-muted-foreground">Sin resultados</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

type HistoryRow = {
  id: string; name: string; dept: string; joined: string;
  end: string; status: "Activo" | "Baja";
  role: string; email: string; personalEmail: string;
  country: string; modality: Employee["modality"];
};

function HistoryTable({
  rows, onReactivate, onOffboard,
}: {
  rows: HistoryRow[];
  onReactivate?: (name: string) => void;
  onOffboard?: (name: string) => void;
}) {
  const showActions = !!(onReactivate || onOffboard);
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>Puesto</TableHead>
            <TableHead>Área</TableHead>
            <TableHead>Ingreso</TableHead>
            <TableHead>Fecha de egreso</TableHead>
            <TableHead>Mail corporativo</TableHead>
            <TableHead>Mail personal</TableHead>
            <TableHead>Estado</TableHead>
            {showActions && <TableHead className="text-right">Acciones</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{r.name}</TableCell>
              <TableCell>{r.role}</TableCell>
              <TableCell>{r.dept}</TableCell>
              <TableCell>{fmtDate(r.joined)}</TableCell>
              <TableCell>{r.end}</TableCell>
              <TableCell className="text-primary">{r.email}</TableCell>
              <TableCell className="text-primary">{r.personalEmail}</TableCell>
              <TableCell>
                <Badge className={cn("text-[11px]", r.status === "Activo" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>
                  {r.status}
                </Badge>
              </TableCell>
              {showActions && (
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {onReactivate && r.status === "Baja" && (
                      <ActionButton icon={RotateCcw} tone="go" compact
                        label="Reactivar" onClick={() => onReactivate(r.name)} />
                    )}
                    {onOffboard && r.status === "Activo" && (
                      <ActionButton icon={UserX} tone="stop" compact
                        label="Dar de baja" onClick={() => onOffboard(r.name)} />
                    )}
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={showActions ? 9 : 8} className="text-center text-sm text-muted-foreground">Sin resultados</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

const TODAY_ISO = new Date().toISOString().slice(0, 10);

function addedAsEmployees(list: AddedPerson[], which: "activo" | "proximo"): Employee[] {
  return list
    .filter((p) => !p.draft && (which === "proximo" ? p.joined > TODAY_ISO : p.joined <= TODAY_ISO))
    .map((p) => ({
      id: p.id, name: p.name, role: p.role, dept: p.dept, country: p.country, office: "—",
      status: which === "proximo" ? "Onboarding" : "Activo", joined: p.joined, birthday: p.birthday,
      modality: p.modality, lead: p.lead, email: p.email,
    }));
}

function Payroll() {
  const [tab, setTab] = useState<Tab>("actuales");
  const [fA, setFA] = useState<Filters>(defaultFilters);
  const [fB, setFB] = useState<Filters>(defaultFilters);
  const [fH, setFH] = useState<Filters>(defaultFilters);
  const store = usePeopleStore();

  // Colaboradores actuales: sólo quienes ya tuvieron su primer día y no están
  // en proceso de baja. Suma a los reactivados desde el historial.
  const activos = useMemo(
    () =>
      [...employees, ...addedAsEmployees(store.addedPeople, "activo")].filter((e) => {
        const stage = store.overrides[e.name];
        if (stage === "en_offboarding" || stage === "baja") return false;
        if (store.reactivated.includes(e.name)) return true;
        return e.status !== "Baja" && e.joined <= TODAY_ISO;
      }),
    [store.overrides, store.reactivated, store.addedPeople],
  );
  const areasA = useMemo(() => Array.from(new Set(activos.map((e) => e.dept))).sort(), [activos]);
  const rolesA = useMemo(() => Array.from(new Set(activos.map((e) => e.role))).sort(), [activos]);
  const countriesA = useMemo(() => Array.from(new Set(activos.map((e) => e.country))).sort(), [activos]);

  const areasX = useMemo(() => Array.from(new Set(exits.map((x) => x.dept))).sort(), []);
  const rolesX = useMemo(() => Array.from(new Set(exits.map((x) => exitRole(x)))).filter((r) => r !== "—").sort(), []);
  const countriesX = useMemo(() => Array.from(new Set(exits.map((x) => exitCountry(x)))).filter((c) => c !== "—").sort(), []);

  const filteredActivos = useMemo(() => applyEmployeeFilters(activos, fA), [activos, fA]);
  const filteredBajas = useMemo(() => applyExitFilters(exits, fB), [fB]);

  const historyRows: HistoryRow[] = useMemo(() => {
    const rows: HistoryRow[] = [
      ...activos.map((e) => ({
        id: e.id, name: e.name, dept: e.dept, joined: e.joined,
        end: "—", status: "Activo" as const,
        role: e.role, email: e.email,
        personalEmail: personalEmails[e.id] ?? "—",
        country: e.country, modality: e.modality,
      })),
      ...exits.map((x) => {
        const extra = exitExtras[x.id];
        return {
          id: x.id, name: x.name, dept: x.dept, joined: x.joined,
          end: fmtDate(x.exitDate), status: "Baja" as const,
          role: extra?.position ?? "—",
          email: extra?.email ?? "—",
          personalEmail: extra?.personalEmail ?? "—",
          country: exitCountry(x),
          modality: exitModality(x),
        };
      }),
    ];
    return rows.sort((a, b) => b.joined.localeCompare(a.joined));
  }, [activos]);

  const areasH = useMemo(() => Array.from(new Set(historyRows.map((r) => r.dept))).sort(), [historyRows]);
  const rolesH = useMemo(() => Array.from(new Set(historyRows.map((r) => r.role))).filter((r) => r !== "—").sort(), [historyRows]);
  const countriesH = useMemo(() => Array.from(new Set(historyRows.map((r) => r.country))).filter((c) => c !== "—").sort(), [historyRows]);
  const filteredHistory = useMemo(() => {
    const q = fH.q.trim().toLowerCase();
    return historyRows.filter((r) => {
      const hay = [r.name, r.role, r.dept, r.country, r.modality, r.email, r.personalEmail, r.status].join(" ").toLowerCase();
      const okQ = !q || hay.includes(q);
      const okD = fH.dept === "all" || r.dept === fH.dept;
      const okR = fH.role === "all" || r.role === fH.role;
      const okC = fH.country === "all" || r.country === fH.country;
      const okM = fH.modality === "all" || r.modality === fH.modality;
      return okQ && okD && okR && okC && okM;
    });
  }, [historyRows, fH]);

  const exportActivos = () => downloadCsv("nomina-actual",
    ["Nombre","Puesto","Área","País de residencia","Modalidad","Ingreso","Cumpleaños","Líder","Mail"],
    filteredActivos.map((e) => [e.name, e.role, e.dept, e.country, e.modality, e.joined, e.birthday, e.lead, e.email]));

  const exportBajas = () => downloadCsv("bajas",
    ["Nombre","Puesto","Área","Ingreso","Fecha de egreso","Antigüedad","Mail personal","Motivo"],
    filteredBajas.map((x) => {
      const ex = exitExtras[x.id];
      return [x.name, ex?.position ?? "", x.dept, x.joined, x.exitDate, x.tenure, ex?.personalEmail ?? "", x.reason];
    }));

  const exportHistory = () => downloadCsv("historial",
    ["Nombre","Puesto","Área","Ingreso","Fecha de egreso","Mail corporativo","Mail personal","Estado"],
    filteredHistory.map((r) => [r.name, r.role, r.dept, r.joined, r.end, r.email, r.personalEmail, r.status]));

  type Kind = "onb" | "off" | "cancel" | "react";
  const [confirm, setConfirm] = useState<{ kind: Kind; name: string; step: 1 | 2 } | null>(null);
  const [exitDate, setExitDate] = useState(TODAY_ISO);
  const [flash, setFlash] = useState<string | null>(null);
  const [fU, setFU] = useState<Filters>(defaultFilters);
  const [wizardOpen, setWizardOpen] = useState(false);

  const areasU = useMemo(() => Array.from(new Set(upcomingHires.map((e) => e.dept))).sort(), []);
  const rolesU = useMemo(() => Array.from(new Set(upcomingHires.map((e) => e.role))).sort(), []);
  const countriesU = useMemo(() => Array.from(new Set(upcomingHires.map((e) => e.country))).sort(), []);
  const filteredUpcoming = useMemo(
    () => applyEmployeeFilters([...upcomingHires, ...addedAsEmployees(store.addedPeople, "proximo")], fU).filter((e) => store.overrides[e.name] !== "en_onboarding"),
    [fU, store.overrides, store.addedPeople],
  );

  const open = (kind: Kind, name: string) => { setExitDate(TODAY_ISO); setConfirm({ kind, name, step: 1 }); };
  const doOnboard = (name: string) => open("onb", name);
  const doOffboard = (name: string) => open("off", name);
  const doCancelExit = (name: string) => open("cancel", name);
  const doReactivate = (name: string) => open("react", name);

  const showFlash = (msg: string) => { setFlash(msg); setTimeout(() => setFlash(null), 3500); };

  const finish = (mode?: "onb" | "direct") => {
    if (!confirm) return;
    const person = { id: confirm.name, name: confirm.name };
    if (confirm.kind === "onb") {
      peopleStore.startOnboarding(person);
      showFlash(`${confirm.name} fue agregado al módulo Onboarding.`);
    } else if (confirm.kind === "off") {
      peopleStore.startOffboarding(person, fmtDate(exitDate));
      showFlash(`${confirm.name} fue agregado al módulo Offboarding. Egreso: ${fmtDate(exitDate)}.`);
    } else if (confirm.kind === "cancel") {
      peopleStore.cancelExit(person);
      if (mode === "onb") {
        peopleStore.startOnboarding(person);
        showFlash(`Se canceló la baja de ${confirm.name} y pasó a Onboarding.`);
      } else {
        peopleStore.reactivateToPayroll(person);
        showFlash(`Se canceló la baja de ${confirm.name} y volvió a Colaboradores actuales.`);
      }
    } else if (mode === "onb") {
      peopleStore.startOnboarding(person);
      showFlash(`${confirm.name} fue reactivado e ingresó al módulo Onboarding.`);
    } else {
      peopleStore.reactivateToPayroll(person);
      showFlash(`${confirm.name} volvió a Colaboradores actuales.`);
    }
    setConfirm(null);
  };

  const exportUpcoming = () => downloadCsv("proximos-ingresos",
    ["Nombre","Puesto","Área","País","Modalidad","Fecha de ingreso","Líder","Mail"],
    filteredUpcoming.map((e) => [e.name, e.role, e.dept, e.country, e.modality, e.joined, e.lead, e.email]));

  return (
    <TooltipProvider delayDuration={100}>
    <div className="space-y-8">
      <NewHireWizard open={wizardOpen} onOpenChange={setWizardOpen} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>NÓMINA</PageTitle>
        <Button className="gap-1.5 uppercase font-semibold" onClick={() => setWizardOpen(true)}>
          <Plus className="h-4 w-4" /> Agregar nuevo colaborador
        </Button>
      </div>

      {flash && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {flash}
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={Users} label="Nómina actual" value={activos.length + 276} />
        <KpiCard icon={UserMinus} label="Bajas históricas" value={exits.length + 33} tone="coral" />
        <KpiCard icon={History} label="Empleados históricos" value={activos.length + exits.length + 309} tone="turq" />
        <KpiCard icon={TrendingUp} label="Nómina vs. mes anterior" value="+3" sub="crecimiento neto" tone="turq" />
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-2xl border border-border bg-card p-1.5 shadow-sm">
        {([
          { key: "actuales",  label: "Colaboradores actuales", Icon: Users,         color: VIOLET },
          { key: "proximos",  label: "Próximos ingresos",      Icon: CalendarClock, color: "#7d4fb8" },
          { key: "bajas",     label: "Bajas",                  Icon: UserMinus,     color: CORAL },
          { key: "historial", label: "Historial de empleados", Icon: History,       color: TURQ },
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
          <FiltersBar filters={fA} onChange={setFA} areas={areasA} roles={rolesA} countries={countriesA} onExport={exportActivos} />
          <EmployeesTable rows={filteredActivos} onOffboard={doOffboard} />
        </>
      )}

      {tab === "proximos" && (
        <>
          <FiltersBar filters={fU} onChange={setFU} areas={areasU} roles={rolesU} countries={countriesU} onExport={exportUpcoming} />
          <EmployeesTable rows={filteredUpcoming} onOnboard={doOnboard} />
        </>
      )}

      {tab === "bajas" && (
        <>
          <FiltersBar filters={fB} onChange={setFB} areas={areasX} roles={rolesX} countries={countriesX} onExport={exportBajas} />
          <ExitsTable rows={filteredBajas} onCancel={doCancelExit} />
        </>
      )}

      {tab === "historial" && (
        <>
          <FiltersBar filters={fH} onChange={setFH} areas={areasH} roles={rolesH} countries={countriesH} onExport={exportHistory} />
          <HistoryTable rows={filteredHistory} onReactivate={doReactivate} onOffboard={doOffboard} />
        </>
      )}

      <Dialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {confirm?.kind === "onb" && "Iniciar onboarding"}
              {confirm?.kind === "off" && (confirm.step === 1 ? "Iniciar proceso de baja" : "Fecha de egreso")}
              {confirm?.kind === "cancel" && (confirm.step === 1 ? "Cancelar baja" : "¿Qué querés hacer con este colaborador?")}
              {confirm?.kind === "react" && (confirm.step === 1 ? "Reactivar colaborador" : "¿Cómo lo reincorporás?")}
            </DialogTitle>
          </DialogHeader>

          {confirm?.step === 1 && (
            <>
              <p className="text-sm">
                {confirm.kind === "onb" && "¿Deseas iniciar el proceso de onboarding para:"}
                {confirm.kind === "off" && "¿Deseas iniciar el proceso de baja para:"}
                {confirm.kind === "cancel" && "¿Deseas cancelar la baja de:"}
                {confirm.kind === "react" && "¿Deseas reactivar a:"}
              </p>
              <p className="text-lg font-bold">{confirm.name}</p>
            </>
          )}

          {confirm?.step === 2 && confirm.kind === "off" && (
            <div className="space-y-2">
              <p className="text-sm">Elegí la fecha de egreso de <span className="font-semibold">{confirm.name}</span>.</p>
              <Input type="date" value={exitDate} onChange={(e) => setExitDate(e.target.value)} />
            </div>
          )}

          {confirm?.step === 2 && (confirm.kind === "react" || confirm.kind === "cancel") && (
            <div className="space-y-2">
              <Button className="w-full justify-start gap-2 bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => finish("onb")}>
                <Rocket className="h-4 w-4" /> Iniciar proceso de onboarding
              </Button>
              <Button variant="outline" className="w-full justify-start gap-2" onClick={() => finish("direct")}>
                <RotateCcw className="h-4 w-4" /> Pasar a colaboradores actuales
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)}>{confirm?.kind === "cancel" ? "Volver" : "Cancelar"}</Button>
            {confirm && !(confirm.step === 2 && (confirm.kind === "react" || confirm.kind === "cancel")) && (
              <Button
                className={confirm.kind === "off" ? "bg-rose-600 text-white hover:bg-rose-700" : "bg-emerald-600 text-white hover:bg-emerald-700"}
                onClick={() => {
                  if (confirm.kind === "onb") finish();
                  else if (confirm.step === 1) setConfirm({ ...confirm, step: 2 });
                  else finish();
                }}
              >
                {confirm.kind === "onb" && "Sí, iniciar onboarding"}
                {confirm.kind === "off" && (confirm.step === 1 ? "Continuar" : "Confirmar baja")}
                {confirm.kind === "cancel" && "Sí, cancelar baja"}
                {confirm.kind === "react" && "Continuar"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  );
}
