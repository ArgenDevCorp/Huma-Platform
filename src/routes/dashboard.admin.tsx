import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus,
  ShieldCheck,
  Pencil,
  Trash2,
  Mail,
  Sparkles,
  Settings2,
  UserPlus,
  CreditCard,
  CalendarClock,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  billingCycle,
  fmtDate,
  fmtUsd,
  planById,
  planChangeQuote,
  readBilling,
  settleBilling,
  writeBilling,
  type Billing,
} from "@/lib/billing";
import { COUNTRIES, formatLocal, getExchangeRates, type FxRates } from "@/lib/fx";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  PLANS,
  needsEnterprise,
  planLimits,
  priceFor,
  readPlanId,
  writePlanId,
  type Plan,
} from "@/lib/plans";
import { usePeopleStore } from "@/lib/people-store";
import { payrollModel } from "@/lib/payroll-model";

export const Route = createFileRoute("/dashboard/admin")({
  head: () =>
    humaHead(
      "Administración",
      "Configuración de secciones, usuarios y permisos del espacio de trabajo.",
    ),
  component: Admin,
});

const VIOLET = "#3A1747";
const TURQ = "#3A1747";

/** Módulos de la plataforma sobre los que se definen permisos. */
const MODULES = [
  "Inicio",
  "Onboarding",
  "Nómina",
  "Legajos",
  "Documentos",
  "Offboarding",
  "Calendarios",
  "Analytics",
  "Encuestas",
  "Plantillas",
  "Administración",
  "Ajustes",
] as const;

type PermLevel = "Ver" | "Editar" | "Sin acceso";
const PERM_LEVELS: PermLevel[] = ["Ver", "Editar", "Sin acceso"];
type PermMap = Record<string, PermLevel>;

const allPerms = (level: PermLevel): PermMap =>
  Object.fromEntries(MODULES.map((m) => [m, level])) as PermMap;

type Person = {
  id: string;
  name: string;
  email: string;
  role: string;
  initials: string;
  kind: "admin" | "collab";
  external?: boolean;
  perms: PermMap;
};

const initialPeople: Person[] = [
  {
    id: "a1",
    name: "Sofía Almeida",
    email: "sofia@huma.app",
    role: "Admin de RRHH",
    initials: "SA",
    kind: "admin",
    perms: allPerms("Editar"),
  },
  {
    id: "a2",
    name: "Florencia Méndez",
    email: "flor@huma.app",
    role: "People Lead",
    initials: "FM",
    kind: "admin",
    perms: allPerms("Editar"),
  },
  {
    id: "c1",
    name: "Mateo Rivera",
    email: "mateo@huma.app",
    role: "Product Designer",
    initials: "MR",
    kind: "collab",
    perms: { ...allPerms("Ver"), Administración: "Sin acceso", Ajustes: "Sin acceso" },
  },
  {
    id: "c2",
    name: "Camila Torres",
    email: "camila@huma.app",
    role: "People Analyst",
    initials: "CT",
    kind: "collab",
    perms: { ...allPerms("Ver"), Nómina: "Editar", Administración: "Sin acceso" },
  },
  {
    id: "c3",
    name: "Noah Becker",
    email: "noah@huma.app",
    role: "DevOps",
    initials: "NB",
    kind: "collab",
    perms: { ...allPerms("Sin acceso"), Inicio: "Ver", Calendarios: "Ver" },
  },
];

const PEOPLE_KEY = "huma-admin-people";

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

function PersonCard({
  p,
  manageMode,
  onEdit,
  onDelete,
}: {
  p: Person;
  manageMode: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <div
        className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-sm font-bold text-white"
        style={{ background: p.kind === "admin" ? VIOLET : TURQ }}
      >
        {p.initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{p.name}</p>
        <p className="truncate text-xs text-primary">{p.email}</p>
        <p className="truncate text-xs text-muted-foreground">{p.role}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {p.kind === "admin" ? (
          <Badge className="gap-1 text-[11px]" style={{ background: "#A9C9EE", color: VIOLET }}>
            <ShieldCheck className="h-3 w-3" /> Acceso completo
          </Badge>
        ) : (
          <Badge className="text-[11px]" style={{ background: "#A9C9EE", color: TURQ }}>
            Permisos personalizados
          </Badge>
        )}
        {p.external && (
          <Badge variant="outline" className="text-[10px]">
            Externo
          </Badge>
        )}
        {manageMode && (
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Permisos
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-[11px] text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="h-3 w-3" /> Eliminar
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Admin() {
  const [people, setPeople] = useState<Person[]>(initialPeople);
  const [planId, setPlanId] = useState<Plan["id"]>("pro");
  // Usuarios, permisos y plan se guardan localmente.
  const [loaded, setLoaded] = useState(false);
  const today = new Date().toLocaleDateString("sv-SE");
  const [billing, setBilling] = useState<Billing | null>(null);
  const [fx, setFx] = useState<FxRates | null>(null);
  // El precio depende de los colaboradores activos de la nómina.
  const store = usePeopleStore();
  const seats = useMemo(() => payrollModel(store, today).active.length, [store, today]);
  useEffect(() => {
    // "Resumen" pasó a llamarse "Inicio": los permisos guardados con el nombre anterior se conservan.
    try {
      const raw = localStorage.getItem(PEOPLE_KEY);
      if (raw)
        setPeople(
          (JSON.parse(raw) as Person[]).map((p) =>
            p.perms.Resumen && !p.perms.Inicio
              ? { ...p, perms: { ...p.perms, Inicio: p.perms.Resumen } }
              : p,
          ),
        );
    } catch {
      /* datos ilegibles: se usan los de ejemplo */
    }
    // Se ponen al día los débitos mensuales y se aplica la baja de plan programada si ya llegó.
    const stored = readPlanId();
    const settled = settleBilling(readBilling(stored, today, seats), stored, today, seats);
    setPlanId(settled.planId);
    writePlanId(settled.planId);
    setBilling(settled.billing);
    writeBilling(settled.billing);
    if (settled.applied)
      toast.info(`Tu plan cambió a ${settled.applied.name}, como estaba programado.`);
    getExchangeRates().then(setFx);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(PEOPLE_KEY, JSON.stringify(people));
    } catch {
      /* almacenamiento no disponible */
    }
  }, [people, loaded]);
  const plan = PLANS.find((p) => p.id === planId) ?? PLANS[1];
  // Elegir un plan abre la confirmación con lo que se va a debitar.
  const [target, setTarget] = useState<Plan | null>(null);
  const [accepted, setAccepted] = useState(false);
  const choosePlan = (p: Plan) => {
    setTarget(p);
    setAccepted(false);
    setPlanModalOpen(false);
  };
  const country = COUNTRIES.find((c) => c.code === billing?.method.countryCode) ?? COUNTRIES[0];
  const local = (usd: number) =>
    fx && country.currency !== "USD" ? ` (≈ ${formatLocal(usd, country, fx)})` : "";
  const methodLabel = billing ? `${billing.method.brand} terminada en ${billing.method.last4}` : "";
  const saveBilling = (b: Billing) => {
    setBilling(b);
    writeBilling(b);
  };
  const confirmChange = () => {
    if (!target || !billing) return;
    const q = planChangeQuote(plan, target, billing.since, today, seats);
    if (q.kind === "upgrade") {
      setPlanId(target.id);
      writePlanId(target.id);
      // Si había una baja programada, queda sin efecto.
      saveBilling({
        ...billing,
        scheduled: undefined,
        history: [
          ...billing.history,
          {
            date: today,
            concept: `Cambio ${plan.name} → ${target.name} · diferencia proporcional`,
            usd: q.amount,
          },
        ],
      });
      toast.success(`Plan cambiado a ${target.name}`, {
        description: `Se debitaron ${fmtUsd(q.amount)} de tu ${methodLabel}.`,
      });
    } else {
      saveBilling({ ...billing, scheduled: { planId: target.id, on: q.effective } });
      toast.success(`Cambio a ${target.name} programado para el ${fmtDate(q.effective)}`, {
        description: `Hasta entonces seguís con ${plan.name}.`,
      });
    }
    setTarget(null);
  };
  const cancelScheduled = () => {
    if (!billing) return;
    saveBilling({ ...billing, scheduled: undefined });
    toast.success(`Seguís con el plan ${plan.name}`);
  };
  const [manageMode, setManageMode] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [draftPerms, setDraftPerms] = useState<PermMap>(allPerms("Ver"));
  const [inviteKind, setInviteKind] = useState<"admin" | "collab" | null>(null);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("");

  const admins = people.filter((p) => p.kind === "admin");
  const collabs = people.filter((p) => p.kind === "collab");

  const openEdit = (p: Person) => {
    setEditing(p);
    setDraftPerms({ ...p.perms });
  };

  const savePerms = () => {
    if (!editing) return;
    setPeople((prev) => prev.map((p) => (p.id === editing.id ? { ...p, perms: draftPerms } : p)));
    toast.success(`Permisos actualizados para ${editing.name}`);
    setEditing(null);
  };

  const submitInvite = () => {
    if (!inviteKind) return;
    if (inviteKind === "admin" && admins.length >= plan.admins) {
      toast.error(
        `Tu plan ${plan.name} permite hasta ${plan.admins} administradores. Cambiá de plan para sumar más.`,
      );
      return;
    }
    const email = inviteEmail.trim().toLowerCase();
    if (!inviteName.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
      toast.error("Completá nombre y un correo corporativo válido.");
      return;
    }
    const isExternal = !email.endsWith("@huma.app");
    setPeople((prev) => [
      ...prev,
      {
        id: `p-${Date.now()}`,
        name: inviteName.trim(),
        email,
        role: inviteRole.trim() || (inviteKind === "admin" ? "Administrador" : "Colaborador"),
        initials: initialsOf(inviteName),
        kind: inviteKind,
        external: inviteKind === "admin" && isExternal,
        perms: inviteKind === "admin" ? allPerms("Editar") : allPerms("Ver"),
      },
    ]);
    toast.success(`Invitación enviada a ${email}`);
    setInviteKind(null);
    setInviteName("");
    setInviteEmail("");
    setInviteRole("");
  };

  const removePerson = (p: Person) => {
    setPeople((prev) => prev.filter((x) => x.id !== p.id));
    toast.success(`${p.name} ya no tiene acceso`);
  };

  return (
    <div className="space-y-8">
      <div>
        <PageTitle>ADMINISTRACIÓN</PageTitle>
        <p className="text-sm text-muted-foreground">
          Accesos, permisos por módulo y plan del workspace.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="gap-1.5" onClick={() => setInviteKind("admin")}>
          <Plus className="h-4 w-4" /> Agregar administrador
        </Button>
        <Button className="gap-1.5" variant="secondary" onClick={() => setInviteKind("collab")}>
          <UserPlus className="h-4 w-4" /> Agregar colaborador con permisos
        </Button>
        <Button
          variant={manageMode ? "default" : "outline"}
          className="gap-1.5"
          onClick={() => setManageMode((v) => !v)}
        >
          <Settings2 className="h-4 w-4" />{" "}
          {manageMode ? "Terminar de administrar" : "Administrar permisos"}
        </Button>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: VIOLET }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Administradores actuales</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {admins.map((p) => (
            <PersonCard
              key={p.id}
              p={p}
              manageMode={manageMode}
              onEdit={() => openEdit(p)}
              onDelete={() => removePerson(p)}
            />
          ))}
        </div>

        <Card className="flex flex-wrap items-center justify-between gap-3 border-dashed p-4">
          <div>
            <p className="text-sm">
              Plan <span className="font-bold">{plan.name}</span>: {admins.length} de {plan.admins}{" "}
              administradores · {collabs.length} personas con permisos (líderes ilimitados).
            </p>
            <p className="text-xs text-muted-foreground">
              Cambiá de plan para sumar más administradores.
            </p>
          </div>
          <Button variant="outline" className="gap-1.5" onClick={() => setPlanModalOpen(true)}>
            <Sparkles className="h-4 w-4" /> Cambiar plan
          </Button>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: TURQ }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Personas con permisos</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {collabs.map((p) => (
            <PersonCard
              key={p.id}
              p={p}
              manageMode={manageMode}
              onEdit={() => openEdit(p)}
              onDelete={() => removePerson(p)}
            />
          ))}
        </div>
      </section>

      {billing &&
        (() => {
          const cycle = billingCycle(billing.since, today);
          const nextPlan =
            billing.scheduled && billing.scheduled.on <= cycle.next
              ? planById(billing.scheduled.planId)
              : plan;
          return (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-6 w-1 rounded-full" style={{ background: VIOLET }} />
                <h2 className="text-lg font-bold uppercase tracking-tight">Plan y facturación</h2>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <Card className="p-5">
                  <p className="text-xs text-muted-foreground">Plan actual</p>
                  <p className="mt-1 font-display text-2xl font-extrabold">{plan.name}</p>
                  <p className="text-sm">
                    {fmtUsd(priceFor(plan, seats))} por mes{local(priceFor(plan, seats))}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {seats} colaboradores activos × {fmtUsd(plan.perSeat)} · mín.{" "}
                    {fmtUsd(plan.minimum)}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 gap-1.5"
                    onClick={() => setPlanModalOpen(true)}
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Cambiar plan
                  </Button>
                </Card>
                <Card className="p-5">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarClock className="h-3.5 w-3.5" /> Próximo débito
                  </p>
                  <p className="mt-1 font-display text-2xl font-extrabold">{fmtDate(cycle.next)}</p>
                  <p className="text-sm">
                    {fmtUsd(priceFor(nextPlan, seats))} · plan {nextPlan.name}
                    {local(priceFor(nextPlan, seats))}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Se debita el día {Number(billing.since.slice(8, 10))} de cada mes (alta:{" "}
                    {fmtDate(billing.since)}).
                  </p>
                </Card>
                <Card className="p-5">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CreditCard className="h-3.5 w-3.5" /> Medio de pago
                  </p>
                  <p className="mt-1 font-display text-2xl font-extrabold">
                    {billing.method.brand} •••• {billing.method.last4}
                  </p>
                  <p className="text-sm">
                    {country.flag} {country.name} · {country.currency}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Para cambiarlo, escribinos a opsbyhuma@gmail.com.
                  </p>
                </Card>
              </div>
              {needsEnterprise(seats) && (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-celeste bg-celeste/25 p-4">
                  <p className="text-sm">
                    Tienen <b>{seats} colaboradores activos</b>: con más de 200 les conviene el plan{" "}
                    <b>Empresas</b>, con precio por volumen.
                  </p>
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com&su=${encodeURIComponent("Plan Empresas")}&body=${encodeURIComponent(`Hola, somos ${seats} colaboradores y queremos conocer el plan Empresas.`)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Hablar con ventas
                    </a>
                  </Button>
                </Card>
              )}
              {billing.scheduled && (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-rosa bg-rosa/15 p-4">
                  <p className="text-sm">
                    El <b>{fmtDate(billing.scheduled.on)}</b> tu plan pasa de <b>{plan.name}</b> a{" "}
                    <b>{planById(billing.scheduled.planId).name}</b>. Hasta entonces seguís usando{" "}
                    {plan.name}.
                  </p>
                  <Button size="sm" variant="outline" onClick={cancelScheduled}>
                    Cancelar el cambio
                  </Button>
                </Card>
              )}
              <Card className="p-5">
                <p className="mb-3 text-sm font-semibold">Últimos débitos</p>
                <ul className="divide-y divide-border text-sm">
                  {[...billing.history]
                    .sort((x, y) => y.date.localeCompare(x.date))
                    .slice(0, 6)
                    .map((c, i) => (
                      <li
                        key={i}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <span className="text-muted-foreground">{fmtDate(c.date)}</span>
                        <span className="flex-1 px-2">{c.concept}</span>
                        <span className="font-semibold">{fmtUsd(c.usd)}</span>
                      </li>
                    ))}
                </ul>
              </Card>
            </section>
          );
        })()}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: "#3A1747" }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">Administradores externos</h2>
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="font-bold">HUMA</p>
            <p className="text-sm text-muted-foreground">opsbyhuma@gmail.com</p>
            <p className="mt-2 max-w-xl text-xs text-muted-foreground">
              Este usuario corresponde al equipo de HUMA y tiene permiso para acceder a la
              plataforma. Los administradores de la empresa no pueden editar ni modificar sus
              permisos.
            </p>
          </div>
          <span
            className="rounded-full px-3 py-1 text-xs font-bold text-white"
            style={{ background: "#3A1747" }}
          >
            Acceso completo · Protegido
          </span>
        </Card>
      </section>

      <section>
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold uppercase tracking-tight">¿Tenés alguna duda?</h3>
              <p className="text-sm text-muted-foreground">Contactate con el equipo de HUMA.</p>
            </div>
            <Button asChild variant="outline" className="gap-1.5">
              <a
                href="https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com"
                target="_blank"
                rel="noreferrer"
              >
                <Mail className="h-4 w-4" /> Correo electrónico
              </a>
            </Button>
          </div>
        </Card>
      </section>

      {/* Matriz de permisos por módulo */}
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">Permisos por módulo</DialogTitle>
            <DialogDescription>
              {editing?.name} · {editing?.email}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
            {MODULES.map((m) => (
              <div
                key={m}
                className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5"
              >
                <span className="text-sm font-medium">{m}</span>
                <div className="flex gap-1">
                  {PERM_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDraftPerms((prev) => ({ ...prev, [m]: lvl }))}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                        draftPerms[m] === lvl
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={savePerms}>Guardar permisos</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Alta de administrador / colaborador */}
      <Dialog
        open={!!inviteKind}
        onOpenChange={(v) => {
          if (!v) setInviteKind(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {inviteKind === "admin"
                ? "Agregar administrador"
                : "Agregar colaborador con permisos"}
            </DialogTitle>
            <DialogDescription>
              {inviteKind === "admin"
                ? "Podés sumar administradores internos o externos usando su correo corporativo."
                : "Definí después qué puede ver o editar en cada módulo."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-name">Nombre y apellido</Label>
              <Input
                id="inv-name"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Ej. Lucía Fernández"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-email">Correo corporativo</Label>
              <Input
                id="inv-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="lucia@empresa.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-role">Puesto</Label>
              <Input
                id="inv-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                placeholder="Ej. HR Business Partner"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setInviteKind(null)}>
              Cancelar
            </Button>
            <Button onClick={submitInvite}>Enviar invitación</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmación del cambio de plan */}
      <Dialog
        open={!!target}
        onOpenChange={(v) => {
          if (!v) setTarget(null);
        }}
      >
        <DialogContent className="max-w-lg">
          {target &&
            billing &&
            (() => {
              const q = planChangeQuote(plan, target, billing.since, today, seats);
              const up = q.kind === "upgrade";
              const admins = people.filter((x) => x.kind === "admin").length;
              const overLimit = !up && admins > target.admins;
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                      {up ? (
                        <ArrowUpRight className="h-5 w-5 text-primary" />
                      ) : (
                        <ArrowDownRight className="h-5 w-5 text-primary" />
                      )}
                      Vas a cambiar tu plan {plan.name} por el plan {target.name}
                    </DialogTitle>
                    <DialogDescription>{target.name} incluye:</DialogDescription>
                  </DialogHeader>
                  <ul className="grid gap-1.5 rounded-xl bg-muted/50 p-4 text-sm">
                    {planLimits(target).map((l, i) => {
                      const before = planLimits(plan)[i];
                      return (
                        <li key={l} className="flex items-center justify-between gap-2">
                          <span>{l}</span>
                          {before !== l && (
                            <span className="text-xs text-muted-foreground">
                              antes: {before.replace(/^Hasta /, "")}
                            </span>
                          )}
                        </li>
                      );
                    })}
                    {target.includes.slice(0, 4).map((f) => (
                      <li key={f} className="text-muted-foreground">
                        · {f}
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm">
                    Con tus <b>{seats} colaboradores activos</b>: {fmtUsd(q.fromPrice)} por mes en{" "}
                    {plan.name} → <b>{fmtUsd(q.nextAmount)} por mes</b> en {target.name}.
                  </p>
                  {up ? (
                    <div className="space-y-2 text-sm">
                      <p>
                        Tu mes en curso va del {fmtDate(q.cycle.start)} al {fmtDate(q.cycle.next)} y
                        quedan{" "}
                        <b>
                          {q.cycle.daysLeft} de {q.cycle.totalDays} días
                        </b>
                        .
                      </p>
                      <div className="rounded-xl border-2 border-ciruela p-4">
                        <p>
                          Si aceptás, hoy se debitarán de tu <b>{methodLabel}</b>:
                        </p>
                        <p className="mt-1 font-display text-3xl font-extrabold">
                          {fmtUsd(q.amount)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          ({fmtUsd(q.nextAmount)} − {fmtUsd(q.fromPrice)}) × {q.cycle.daysLeft}/
                          {q.cycle.totalDays} días{local(q.amount)}
                        </p>
                      </div>
                      <p className="text-muted-foreground">
                        El cambio es inmediato. Desde el {fmtDate(q.cycle.next)} se debitarán{" "}
                        {fmtUsd(q.nextAmount)} por mes{local(q.nextAmount)}, según los colaboradores
                        activos de cada mes.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 text-sm">
                      <p>
                        Tu mes ya está pago, así que el cambio se aplica el{" "}
                        <b>{fmtDate(q.effective)}</b>, en tu próximo débito. Hasta entonces seguís
                        usando {plan.name}.
                      </p>
                      <p>
                        Hoy no se debita nada. Desde el {fmtDate(q.effective)} se debitarán{" "}
                        <b>{fmtUsd(q.nextAmount)} por mes</b> de tu {methodLabel}
                        {local(q.nextAmount)}.
                      </p>
                      {overLimit && (
                        <p className="rounded-xl bg-rosa/25 p-3">
                          Antes del {fmtDate(q.effective)} tenés que quedar dentro de los límites de{" "}
                          {target.name}: hoy hay {admins} administradores y {target.name} permite
                          hasta {target.admins}.
                        </p>
                      )}
                    </div>
                  )}
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={accepted}
                      onCheckedChange={(v) => setAccepted(v === true)}
                      className="mt-0.5"
                    />
                    <span>
                      {up
                        ? `Acepto el débito de ${fmtUsd(q.amount)} y el nuevo valor mensual.`
                        : `Acepto el cambio a ${target.name} desde el ${fmtDate(q.effective)}.`}
                    </span>
                  </label>
                  <DialogFooter className="gap-2">
                    <Button variant="ghost" onClick={() => setTarget(null)}>
                      Cancelar
                    </Button>
                    <Button disabled={!accepted} onClick={confirmChange}>
                      {up ? `Aceptar y pagar ${fmtUsd(q.amount)}` : "Programar cambio"}
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>

      <Dialog open={planModalOpen} onOpenChange={setPlanModalOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">Planes disponibles</DialogTitle>
            <DialogDescription>
              Precio por colaborador activo, con un mínimo por plan; acá ves cuánto pagarían hoy con{" "}
              {seats} colaboradores. Si subís de plan, hoy se debita la diferencia por los días que
              quedan del mes; si bajás, el cambio se aplica en el próximo débito.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 md:grid-cols-3">
            {PLANS.map((p) => {
              const current = p.id === plan.id;
              return (
                <Card
                  key={p.id}
                  className={`flex flex-col p-4 ${current ? "ring-2 ring-primary" : ""}`}
                >
                  <p className="font-display text-xl font-extrabold">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.tagline}</p>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-2xl font-black">{fmtUsd(priceFor(p, seats))}</span>
                    <span className="text-xs text-muted-foreground">/ mes</span>
                  </div>
                  <ul className="mt-3 flex-1 space-y-1 text-xs">
                    {planLimits(p).map((l) => (
                      <li key={l}>· {l}</li>
                    ))}
                  </ul>
                  {billing?.scheduled?.planId === p.id && (
                    <p className="mt-2 text-xs font-semibold text-primary">
                      Programado desde el {fmtDate(billing.scheduled.on)}
                    </p>
                  )}
                  <Button
                    className="mt-4 w-full"
                    variant={current ? "outline" : "default"}
                    disabled={current}
                    onClick={() => choosePlan(p)}
                  >
                    {current
                      ? "Plan actual"
                      : priceFor(p, seats) > priceFor(plan, seats)
                        ? "Subir a este plan"
                        : "Bajar a este plan"}
                  </Button>
                </Card>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
