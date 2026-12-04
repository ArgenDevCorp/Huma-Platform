import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PageTitle } from "@/components/page-title";
import { NewHireWizard, PendingDrafts } from "@/components/new-hire-wizard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Users,
  UserMinus,
  History,
  TrendingUp,
  Plus,
  Search,
  Download,
  X,
  Rocket,
  UserX,
  Undo2,
  RotateCcw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { peopleStore, usePeopleStore, type ExitDetails } from "@/lib/people-store";
import { payrollModel, type PayrollPerson } from "@/lib/payroll-model";
import { toast } from "sonner";

export const Route = createFileRoute("/dashboard/payroll")({
  component: Payroll,
  head: () => ({
    meta: [
      { title: "Nómina | HUMA" },
      {
        name: "description",
        content: "Gestioná ingresos, bajas y el historial de colaboradores en HUMA.",
      },
      { property: "og:title", content: "Nómina | HUMA" },
      { property: "og:description", content: "Ingresos, bajas y legajos conectados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
type Tab = "actuales" | "proximos" | "bajas" | "historial";
type SortKey = keyof PayrollPerson | "tenure";
type Filter = {
  q: string;
  dept: string;
  role: string;
  country: string;
  modality: string;
  lifecycle: string;
  reason: string;
  exitType: string;
};
const EMPTY: Filter = {
  q: "",
  dept: "all",
  role: "all",
  country: "all",
  modality: "all",
  lifecycle: "all",
  reason: "all",
  exitType: "all",
};
const today = () => new Date().toLocaleDateString("sv-SE");
const fmt = (s: string) => (s ? s.split("-").reverse().join("/") : "—");
const tenure = (p: PayrollPerson) =>
  Math.max(0, Math.floor((Date.parse(p.exitDate || today()) - Date.parse(p.joined)) / 86400000));
const tabs: { id: Tab; label: string }[] = [
  { id: "actuales", label: "Colaboradores actuales" },
  { id: "proximos", label: "Próximos ingresos" },
  { id: "bajas", label: "Bajas" },
  { id: "historial", label: "Historial de empleados" },
];
const reasons = [
  "Mejor oferta externa",
  "Motivos personales",
  "Fin de proyecto",
  "Desempeño",
  "Reestructuración",
  "Otro",
];
function Mail({ value }: { value: string }) {
  return value ? (
    <a className="text-primary hover:underline" href={`mailto:${value}`}>
      {value}
    </a>
  ) : (
    <>—</>
  );
}
function Payroll() {
  const store = usePeopleStore();
  const model = useMemo(() => payrollModel(store, today()), [store]);
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("actuales");
  const [filters, setFilters] = useState<Record<Tab, Filter>>({
    actuales: { ...EMPTY },
    proximos: { ...EMPTY },
    bajas: { ...EMPTY },
    historial: { ...EMPTY },
  });
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "name", asc: true });
  const [page, setPage] = useState(1);
  const [wizard, setWizard] = useState(false);
  const [confirm, setConfirm] = useState<{
    person: PayrollPerson;
    kind: "onb" | "off" | "cancel" | "react";
    step: number;
  } | null>(null);
  const [details, setDetails] = useState<ExitDetails>({
    exitDate: today(),
    type: "Renuncia",
    reason: reasons[0],
    personalEmail: "",
    rehireable: false,
  });
  const [other, setOther] = useState("");
  const f = filters[tab];
  const base =
    tab === "actuales"
      ? model.active
      : tab === "proximos"
        ? model.upcoming
        : tab === "bajas"
          ? model.leaving
          : model.historical;
  const fields: { key: keyof Filter; label: string }[] = [
    { key: "dept", label: "Área" },
    { key: "role", label: "Puesto" },
    ...(tab === "actuales" || tab === "proximos"
      ? [
          { key: "country" as const, label: "País" },
          { key: "modality" as const, label: "Modalidad" },
        ]
      : [{ key: "lifecycle" as const, label: "Estado" }]),
    ...(tab === "bajas"
      ? [
          { key: "exitType" as const, label: "Tipo de baja" },
          { key: "reason" as const, label: "Motivo" },
        ]
      : []),
  ];
  const activeFilters = Object.entries(f).filter(([k, v]) => v !== EMPTY[k as keyof Filter]).length;
  const update = (next: Filter) => {
    setFilters((fs) => ({ ...fs, [tab]: next }));
    setPage(1);
  };
  const filtered = base
    .filter(
      (p) =>
        Object.values(p).join(" ").toLocaleLowerCase().includes(f.q.trim().toLocaleLowerCase()) &&
        fields.every(({ key }) => f[key] === "all" || p[key as keyof PayrollPerson] === f[key]),
    )
    .sort((a, b) => {
      const av = sort.key === "tenure" ? tenure(a) : String(a[sort.key] ?? "");
      const bv = sort.key === "tenure" ? tenure(b) : String(b[sort.key] ?? "");
      return (
        (typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), "es", { numeric: true })) * (sort.asc ? 1 : -1)
      );
    });
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  const columns: { key: SortKey; label: string }[] = [
    { key: "name", label: "Nombre" },
    { key: "role", label: "Puesto" },
    { key: "dept", label: "Área" },
    ...(tab === "actuales" || tab === "proximos"
      ? [
          { key: "country" as const, label: "País de residencia" },
          { key: "modality" as const, label: "Modalidad" },
        ]
      : []),
    { key: "joined", label: "Ingreso" },
    ...(tab === "actuales" || tab === "proximos"
      ? [
          { key: "birthday" as const, label: "Fecha de nacimiento" },
          { key: "lead" as const, label: "Líder directo" },
        ]
      : []),
    ...(tab === "bajas" || tab === "historial"
      ? [
          { key: "exitDate" as const, label: "Fecha de egreso" },
          { key: "tenure" as const, label: "Antigüedad" },
        ]
      : []),
    ...(tab !== "bajas" ? [{ key: "email" as const, label: "Mail corporativo" }] : []),
    ...(tab === "bajas" || tab === "historial"
      ? [{ key: "personalEmail" as const, label: "Mail personal" }]
      : []),
    ...(tab === "bajas"
      ? [
          { key: "exitType" as const, label: "Tipo de baja" },
          { key: "reason" as const, label: "Motivo" },
          { key: "rehireable" as const, label: "Recontratable" },
        ]
      : []),
    { key: "lifecycle", label: "Estado" },
  ];
  const cellValue = (p: PayrollPerson, key: SortKey): string =>
    key === "tenure"
      ? `${Math.floor(tenure(p) / 365)} años · ${Math.floor((tenure(p) % 365) / 30)} meses`
      : key === "rehireable"
        ? p.rehireable === null
          ? "—"
          : p.rehireable
            ? "Sí"
            : "No"
        : ["joined", "exitDate", "birthday"].includes(key)
          ? fmt(String(p[key] ?? ""))
          : String(p[key] ?? "—");
  const exportCsv = () => {
    const text = [
      columns.map((c) => c.label),
      ...filtered.map((p) => columns.map((c) => cellValue(p, c.key))),
    ]
      .map((row) => row.map((v) => `"${v.replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `huma-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const open = (person: PayrollPerson, kind: "onb" | "off" | "cancel" | "react") => {
    setConfirm({ person, kind, step: 1 });
    setDetails({
      exitDate: today(),
      type: "Renuncia",
      reason: reasons[0],
      personalEmail: person.personalEmail,
      rehireable: false,
    });
    setOther("");
  };
  const finish = (mode?: "onb" | "direct") => {
    if (!confirm) return;
    const { person, kind } = confirm;
    if (kind === "off") {
      if (
        !details.exitDate ||
        details.exitDate < person.joined ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.personalEmail) ||
        (details.reason === "Otro" && !other.trim())
      ) {
        toast.error("Completá la fecha, el motivo y un mail personal válido.");
        return;
      }
      peopleStore.startOffboarding(person, details.exitDate, {
        ...details,
        reason: details.reason === "Otro" ? other.trim() : details.reason,
      });
    } else if (kind === "cancel") peopleStore.cancelExit(person);
    else if (kind === "onb" || mode === "onb") peopleStore.startOnboarding(person);
    else peopleStore.reactivateToPayroll(person);
    setConfirm(null);
    toast.success(
      kind === "off"
        ? "Baja registrada"
        : kind === "cancel"
          ? "Baja cancelada"
          : kind === "react"
            ? "Colaborador reactivado"
            : "Onboarding iniciado",
    );
    if (kind === "onb" || mode === "onb") navigate({ to: "/dashboard/onboarding" });
  };
  return (
    <div className="space-y-6">
      <NewHireWizard open={wizard} onOpenChange={setWizard} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>NÓMINA</PageTitle>
        <Button onClick={() => setWizard(true)}>
          <Plus />
          Agregar nuevo colaborador
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Nómina actual", value: model.counts.active, icon: Users },
          { label: "Bajas históricas", value: model.counts.exits, icon: UserMinus },
          { label: "Empleados históricos", value: model.counts.historical, icon: History },
          {
            label: "Nómina vs. mes anterior",
            value: `${model.counts.delta >= 0 ? "+" : ""}${model.counts.delta}`,
            icon: TrendingUp,
          },
        ].map((k) => (
          <Card key={k.label} className="flex items-center gap-3 p-5">
            <span className="rounded-md bg-primary/10 p-3 text-primary">
              <k.icon />
            </span>
            <div>
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="text-2xl font-bold">{k.value}</p>
            </div>
          </Card>
        ))}
      </div>
      <PendingDrafts />
      <div role="tablist" aria-label="Nómina" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            variant={tab === t.id ? "default" : "outline"}
            onClick={() => {
              setTab(t.id);
              setPage(1);
              setSort({ key: "name", asc: true });
            }}
          >
            {t.label}
            {Object.entries(filters[t.id]).some(([k, v]) => v !== EMPTY[k as keyof Filter]) && (
              <Badge variant="secondary">Filtros</Badge>
            )}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3 border-y border-border py-4">
        <div className="min-w-52 flex-1">
          <Label htmlFor="payroll-search">Buscar en todos los campos</Label>
          <div className="relative mt-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="payroll-search"
              className="pl-9"
              value={f.q}
              placeholder="Buscar colaboradores…"
              onChange={(e) => update({ ...f, q: e.target.value })}
            />
          </div>
        </div>
        {fields.map(({ key, label }) => (
          <div key={key} className="w-40">
            <Label>{label}</Label>
            <Select value={f[key]} onValueChange={(v) => update({ ...f, [key]: v })}>
              <SelectTrigger
                aria-label={label}
                className={`mt-1 ${f[key] !== "all" ? "border-primary ring-1 ring-primary" : ""}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{`Todos · ${label}`}</SelectItem>
                {Array.from(new Set(base.map((p) => String(p[key as keyof PayrollPerson] ?? ""))))
                  .filter(Boolean)
                  .sort()
                  .map((v) => (
                    <SelectItem value={v} key={v}>
                      {v}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        ))}
        {activeFilters > 0 && (
          <Button variant="ghost" onClick={() => update({ ...EMPTY })}>
            <X />
            Limpiar filtros <Badge variant="secondary">{activeFilters}</Badge>
          </Button>
        )}
        <Button variant="outline" onClick={exportCsv}>
          <Download />
          Descargar CSV
        </Button>
      </div>
      <div className="overflow-x-auto border border-border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead
                  key={c.key}
                  aria-sort={sort.key === c.key ? (sort.asc ? "ascending" : "descending") : "none"}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSort({ key: c.key, asc: sort.key === c.key ? !sort.asc : true })
                    }
                  >
                    {c.label}
                    <ArrowUpDown className="h-3 w-3" />
                  </Button>
                </TableHead>
              ))}
              <TableHead>Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((p) => (
              <TableRow key={p.id}>
                {columns.map((c) => (
                  <TableCell key={c.key}>
                    {c.key === "name" ? (
                      <Link
                        to="/dashboard/records"
                        search={{ person: p.name }}
                        className="font-medium text-primary hover:underline"
                      >
                        {p.name}
                      </Link>
                    ) : c.key === "email" || c.key === "personalEmail" ? (
                      <Mail value={p[c.key]} />
                    ) : c.key === "lifecycle" ? (
                      <Badge
                        variant={p.lifecycle === "En proceso de baja" ? "outline" : "secondary"}
                        className={
                          p.lifecycle === "En proceso de baja"
                            ? "bg-warning/20 text-warning-foreground"
                            : ""
                        }
                      >
                        {p.lifecycle}
                      </Badge>
                    ) : (
                      cellValue(p, c.key)
                    )}
                  </TableCell>
                ))}
                <TableCell>
                  <div className="flex flex-nowrap gap-1">
                    {tab === "proximos" ? (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "onb")}>
                        <Rocket />
                        Iniciar onboarding
                      </Button>
                    ) : p.lifecycle === "En proceso de baja" ? (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "cancel")}>
                        <Undo2 />
                        Cancelar baja
                      </Button>
                    ) : p.lifecycle === "Baja" ? (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "react")}>
                        <RotateCcw />
                        Reactivar
                      </Button>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => open(p, "off")}>
                        <UserX />
                        Dar de baja
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length + 1} className="py-8 text-center">
                  Sin resultados
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <div>
          Mostrando {filtered.length ? (currentPage - 1) * 10 + 1 : 0}–
          {Math.min(currentPage * 10, filtered.length)} de {filtered.length} legajos disponibles
          {tab === "actuales" && (
            <p className="text-xs">
              Nómina de ejemplo: {model.counts.active} personas en el total agregado.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Página anterior"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft />
          </Button>
          {currentPage} / {pages}
          <Button
            variant="outline"
            size="icon"
            aria-label="Página siguiente"
            disabled={currentPage === pages}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <Dialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {confirm?.kind === "off"
                ? "Iniciar proceso de baja"
                : confirm?.kind === "cancel"
                  ? "Cancelar baja"
                  : confirm?.kind === "react"
                    ? "Reactivar colaborador"
                    : "Iniciar onboarding"}
            </DialogTitle>
          </DialogHeader>
          <p className="font-semibold">{confirm?.person.name}</p>
          {confirm?.step === 1 && (
            <p>
              ¿Deseás{" "}
              {confirm.kind === "off"
                ? "iniciar la baja"
                : confirm.kind === "cancel"
                  ? "cancelar la baja en proceso"
                  : confirm.kind === "react"
                    ? "reactivar a este colaborador"
                    : "iniciar el onboarding"}
              ?
            </p>
          )}
          {confirm?.step === 2 && confirm.kind === "off" && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="exit-date">Fecha de egreso</Label>
                <Input
                  id="exit-date"
                  type="date"
                  min={confirm.person.joined}
                  value={details.exitDate}
                  onChange={(e) => setDetails({ ...details, exitDate: e.target.value })}
                />
              </div>
              <div>
                <Label>Tipo de baja</Label>
                <Select
                  value={details.type}
                  onValueChange={(v) => setDetails({ ...details, type: v as ExitDetails["type"] })}
                >
                  <SelectTrigger aria-label="Tipo de baja">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Renuncia", "Desvinculación"].map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Motivo</Label>
                <Select
                  value={details.reason}
                  onValueChange={(v) => setDetails({ ...details, reason: v })}
                >
                  <SelectTrigger aria-label="Motivo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {reasons.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {details.reason === "Otro" && (
                <div>
                  <Label htmlFor="other-reason">Otro motivo</Label>
                  <Input
                    id="other-reason"
                    value={other}
                    onChange={(e) => setOther(e.target.value)}
                  />
                </div>
              )}
              <div>
                <Label htmlFor="personal-email">Mail personal</Label>
                <Input
                  id="personal-email"
                  type="email"
                  value={details.personalEmail}
                  onChange={(e) => setDetails({ ...details, personalEmail: e.target.value })}
                />
              </div>
              <Label className="flex items-center gap-2">
                <Checkbox
                  checked={details.rehireable}
                  onCheckedChange={(v) => setDetails({ ...details, rehireable: v === true })}
                />
                Recontratable
              </Label>
            </div>
          )}
          {confirm?.step === 2 && confirm.kind === "react" && (
            <div className="flex flex-col gap-2">
              <Button onClick={() => finish("onb")}>
                <Rocket />
                Iniciar proceso de onboarding
              </Button>
              <Button variant="outline" onClick={() => finish("direct")}>
                <RotateCcw />
                Pasar a colaboradores actuales
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              {confirm?.kind === "cancel" ? "Volver" : "Cancelar"}
            </Button>
            {confirm && !(confirm.kind === "react" && confirm.step === 2) && (
              <Button
                onClick={() => {
                  if (confirm.kind === "onb" || confirm.kind === "cancel" || confirm.step === 2)
                    finish();
                  else setConfirm({ ...confirm, step: 2 });
                }}
              >
                {confirm.kind === "off"
                  ? confirm.step === 1
                    ? "Sí, iniciar baja"
                    : "Guardar baja"
                  : confirm.kind === "cancel"
                    ? "Sí, cancelar baja"
                    : confirm.kind === "onb"
                      ? "Sí, iniciar onboarding"
                      : "Sí, reactivar"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
