import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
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
import { translate, useT } from "@/lib/i18n";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  changeMemberRole as changeMemberRoleFn,
  createInvitation as createInvitationFn,
  listInvitations as fetchInvitations,
  listMembers as fetchMembers,
  revokeInvitation as revokeInvitationFn,
  suspendMember as suspendMemberFn,
  type InvitationRow,
  type MemberRole,
  type MemberRow,
} from "@/lib/invitations.functions";

export const Route = createFileRoute("/dashboard/admin")({
  head: () => humaHead(translate("admin.meta.title"), translate("admin.meta.description")),
  component: Admin,
});

const VIOLET = "#3A1747";
const TURQ = "#3A1747";

/** Platform modules on which permissions are defined. */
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

/** Display keys for the module identifiers (the identifiers are stored as permission keys). */
const MODULE_LABEL_KEYS: Record<(typeof MODULES)[number], string> = {
  Inicio: "admin.modules.home",
  Onboarding: "admin.modules.onboarding",
  Nómina: "admin.modules.payroll",
  Legajos: "admin.modules.records",
  Documentos: "admin.modules.documents",
  Offboarding: "admin.modules.offboarding",
  Calendarios: "admin.modules.calendars",
  Analytics: "admin.modules.analytics",
  Encuestas: "admin.modules.surveys",
  Plantillas: "admin.modules.templates",
  Administración: "admin.modules.admin",
  Ajustes: "admin.modules.settings",
};

type PermLevel = "Ver" | "Editar" | "Sin acceso";
/** Display keys for the stored permission levels. */
const PERM_LEVEL_KEYS: Record<PermLevel, string> = {
  Ver: "admin.permLevels.view",
  Editar: "admin.permLevels.edit",
  "Sin acceso": "admin.permLevels.none",
};

/** Renders a translated message, turning <b>...</b> segments into bold text. */
function rich(msg: string): ReactNode {
  return msg
    .split(/(<b>.*?<\/b>)/)
    .map((part, i) =>
      part.startsWith("<b>") ? (
        <b key={i}>{part.slice(3, -4)}</b>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
}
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
  const { t } = useT();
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
            <ShieldCheck className="h-3 w-3" /> {t("admin.card.fullAccess")}
          </Badge>
        ) : (
          <Badge className="text-[11px]" style={{ background: "#A9C9EE", color: TURQ }}>
            {t("admin.card.customPerms")}
          </Badge>
        )}
        {p.external && (
          <Badge variant="outline" className="text-[10px]">
            {t("admin.card.external")}
          </Badge>
        )}
        {manageMode && (
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" onClick={onEdit}>
              <Pencil className="h-3 w-3" /> {t("admin.card.perms")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-[11px] text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="h-3 w-3" /> {t("admin.card.remove")}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Admin() {
  const { t } = useT();
  const [people, setPeople] = useState<Person[]>(initialPeople);
  const [planId, setPlanId] = useState<Plan["id"]>("pro");
  // Users, permissions and plan are stored locally.
  const [loaded, setLoaded] = useState(false);
  const today = new Date().toLocaleDateString("sv-SE");
  const [billing, setBilling] = useState<Billing | null>(null);
  const [fx, setFx] = useState<FxRates | null>(null);
  // The price depends on the payroll's active employees.
  const store = usePeopleStore();
  const seats = useMemo(() => payrollModel(store, today).active.length, [store, today]);
  useEffect(() => {
    // "Resumen" was renamed "Inicio": permissions saved under the old name are kept.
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
      /* unreadable data: the sample ones are used */
    }
    // Bring monthly charges up to date and apply the scheduled downgrade if it is due.
    const stored = readPlanId();
    const settled = settleBilling(readBilling(stored, today, seats), stored, today, seats);
    setPlanId(settled.planId);
    writePlanId(settled.planId);
    setBilling(settled.billing);
    writeBilling(settled.billing);
    if (settled.applied)
      toast.info(translate("admin.toasts.planApplied", { plan: settled.applied.name }));
    getExchangeRates().then(setFx);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(PEOPLE_KEY, JSON.stringify(people));
    } catch {
      /* storage unavailable */
    }
  }, [people, loaded]);
  const plan = PLANS.find((p) => p.id === planId) ?? PLANS[1];
  // Choosing a plan opens the confirmation with what will be charged.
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
  const methodLabel = billing
    ? t("admin.billing.methodLabel", { brand: billing.method.brand, last4: billing.method.last4 })
    : "";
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
      // If there was a scheduled downgrade, it is cancelled.
      saveBilling({
        ...billing,
        scheduled: undefined,
        history: [
          ...billing.history,
          {
            date: today,
            concept: t("admin.billing.changeConcept", { from: plan.name, to: target.name }),
            usd: q.amount,
          },
        ],
      });
      toast.success(t("admin.toasts.planChanged", { plan: target.name }), {
        description: t("admin.toasts.planChangedDesc", {
          amount: fmtUsd(q.amount),
          method: methodLabel,
        }),
      });
    } else {
      saveBilling({ ...billing, scheduled: { planId: target.id, on: q.effective } });
      toast.success(
        t("admin.toasts.changeScheduled", { plan: target.name, date: fmtDate(q.effective) }),
        { description: t("admin.toasts.changeScheduledDesc", { plan: plan.name }) },
      );
    }
    setTarget(null);
  };
  const cancelScheduled = () => {
    if (!billing) return;
    saveBilling({ ...billing, scheduled: undefined });
    toast.success(t("admin.toasts.keepPlan", { plan: plan.name }));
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
    toast.success(t("admin.toasts.permsUpdated", { name: editing.name }));
    setEditing(null);
  };

  const submitInvite = () => {
    if (!inviteKind) return;
    if (inviteKind === "admin" && admins.length >= plan.admins) {
      toast.error(t("admin.toasts.adminLimit", { plan: plan.name, max: plan.admins }));
      return;
    }
    const email = inviteEmail.trim().toLowerCase();
    if (!inviteName.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
      toast.error(t("admin.toasts.invalidInvite"));
      return;
    }
    const isExternal = !email.endsWith("@huma.app");
    setPeople((prev) => [
      ...prev,
      {
        id: `p-${Date.now()}`,
        name: inviteName.trim(),
        email,
        role:
          inviteRole.trim() ||
          (inviteKind === "admin"
            ? t("admin.invite.defaultAdminRole")
            : t("admin.invite.defaultCollabRole")),
        initials: initialsOf(inviteName),
        kind: inviteKind,
        external: inviteKind === "admin" && isExternal,
        perms: inviteKind === "admin" ? allPerms("Editar") : allPerms("Ver"),
      },
    ]);
    toast.success(t("admin.toasts.inviteSent", { email }));
    setInviteKind(null);
    setInviteName("");
    setInviteEmail("");
    setInviteRole("");
  };

  const removePerson = (p: Person) => {
    setPeople((prev) => prev.filter((x) => x.id !== p.id));
    toast.success(t("admin.toasts.accessRemoved", { name: p.name }));
  };

  return (
    <div className="space-y-8">
      <div>
        <PageTitle>{t("admin.title")}</PageTitle>
        <p className="text-sm text-muted-foreground">{t("admin.subtitle")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="gap-1.5" onClick={() => setInviteKind("admin")}>
          <Plus className="h-4 w-4" /> {t("admin.actions.addAdmin")}
        </Button>
        <Button className="gap-1.5" variant="secondary" onClick={() => setInviteKind("collab")}>
          <UserPlus className="h-4 w-4" /> {t("admin.actions.addCollab")}
        </Button>
        <Button
          variant={manageMode ? "default" : "outline"}
          className="gap-1.5"
          onClick={() => setManageMode((v) => !v)}
        >
          <Settings2 className="h-4 w-4" />{" "}
          {manageMode ? t("admin.actions.finishManaging") : t("admin.actions.managePerms")}
        </Button>
      </div>

      <UsersAndInvitations />

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: VIOLET }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">
            {t("admin.sections.currentAdmins")}
          </h2>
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
              {rich(
                t("admin.planSummary", {
                  plan: plan.name,
                  admins: admins.length,
                  max: plan.admins,
                  collabs: collabs.length,
                }),
              )}
            </p>
            <p className="text-xs text-muted-foreground">{t("admin.planSummaryHint")}</p>
          </div>
          <Button variant="outline" className="gap-1.5" onClick={() => setPlanModalOpen(true)}>
            <Sparkles className="h-4 w-4" /> {t("admin.actions.changePlan")}
          </Button>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-6 w-1 rounded-full" style={{ background: TURQ }} />
          <h2 className="text-lg font-bold uppercase tracking-tight">
            {t("admin.sections.peopleWithPerms")}
          </h2>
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
                <h2 className="text-lg font-bold uppercase tracking-tight">
                  {t("admin.sections.planBilling")}
                </h2>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <Card className="p-5">
                  <p className="text-xs text-muted-foreground">{t("admin.billing.currentPlan")}</p>
                  <p className="mt-1 font-display text-2xl font-extrabold">{plan.name}</p>
                  <p className="text-sm">
                    {t("admin.billing.perMonth", { amount: fmtUsd(priceFor(plan, seats)) })}
                    {local(priceFor(plan, seats))}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("admin.billing.seatsDetail", {
                      seats,
                      perSeat: fmtUsd(plan.perSeat),
                      minimum: fmtUsd(plan.minimum),
                    })}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 gap-1.5"
                    onClick={() => setPlanModalOpen(true)}
                  >
                    <Sparkles className="h-3.5 w-3.5" /> {t("admin.actions.changePlan")}
                  </Button>
                </Card>
                <Card className="p-5">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarClock className="h-3.5 w-3.5" /> {t("admin.billing.nextCharge")}
                  </p>
                  <p className="mt-1 font-display text-2xl font-extrabold">{fmtDate(cycle.next)}</p>
                  <p className="text-sm">
                    {t("admin.billing.nextChargeDetail", {
                      amount: fmtUsd(priceFor(nextPlan, seats)),
                      plan: nextPlan.name,
                    })}
                    {local(priceFor(nextPlan, seats))}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("admin.billing.chargeDay", {
                      day: Number(billing.since.slice(8, 10)),
                      since: fmtDate(billing.since),
                    })}
                  </p>
                </Card>
                <Card className="p-5">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CreditCard className="h-3.5 w-3.5" /> {t("admin.billing.paymentMethod")}
                  </p>
                  <p className="mt-1 font-display text-2xl font-extrabold">
                    {billing.method.brand} •••• {billing.method.last4}
                  </p>
                  <p className="text-sm">
                    {country.flag} {country.name} · {country.currency}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("admin.billing.changeMethod")}
                  </p>
                </Card>
              </div>
              {needsEnterprise(seats) && (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-celeste bg-celeste/25 p-4">
                  <p className="text-sm">{rich(t("admin.billing.enterprise", { seats }))}</p>
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com&su=${encodeURIComponent(t("admin.billing.enterpriseMailSubject"))}&body=${encodeURIComponent(t("admin.billing.enterpriseMailBody", { seats }))}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t("admin.billing.talkToSales")}
                    </a>
                  </Button>
                </Card>
              )}
              {billing.scheduled && (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-rosa bg-rosa/15 p-4">
                  <p className="text-sm">
                    {rich(
                      t("admin.billing.scheduled", {
                        date: fmtDate(billing.scheduled.on),
                        from: plan.name,
                        to: planById(billing.scheduled.planId).name,
                      }),
                    )}
                  </p>
                  <Button size="sm" variant="outline" onClick={cancelScheduled}>
                    {t("admin.billing.cancelChange")}
                  </Button>
                </Card>
              )}
              <Card className="p-5">
                <p className="mb-3 text-sm font-semibold">{t("admin.billing.recentCharges")}</p>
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
          <h2 className="text-lg font-bold uppercase tracking-tight">
            {t("admin.sections.externalAdmins")}
          </h2>
        </div>
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="font-bold">HUMA</p>
            <p className="text-sm text-muted-foreground">opsbyhuma@gmail.com</p>
            <p className="mt-2 max-w-xl text-xs text-muted-foreground">
              {t("admin.external.description")}
            </p>
          </div>
          <span
            className="rounded-full px-3 py-1 text-xs font-bold text-white"
            style={{ background: "#3A1747" }}
          >
            {t("admin.external.badge")}
          </span>
        </Card>
      </section>

      <section>
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold uppercase tracking-tight">
                {t("admin.help.title")}
              </h3>
              <p className="text-sm text-muted-foreground">{t("admin.help.subtitle")}</p>
            </div>
            <Button asChild variant="outline" className="gap-1.5">
              <a
                href="https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com"
                target="_blank"
                rel="noreferrer"
              >
                <Mail className="h-4 w-4" /> {t("admin.help.email")}
              </a>
            </Button>
          </div>
        </Card>
      </section>

      {/* Permission matrix by module */}
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {t("admin.permsDialog.title")}
            </DialogTitle>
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
                <span className="text-sm font-medium">{t(MODULE_LABEL_KEYS[m])}</span>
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
                      {t(PERM_LEVEL_KEYS[lvl])}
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
            <Button onClick={savePerms}>{t("admin.permsDialog.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add admin / employee */}
      <Dialog
        open={!!inviteKind}
        onOpenChange={(v) => {
          if (!v) setInviteKind(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {inviteKind === "admin" ? t("admin.actions.addAdmin") : t("admin.actions.addCollab")}
            </DialogTitle>
            <DialogDescription>
              {inviteKind === "admin"
                ? t("admin.invite.adminDescription")
                : t("admin.invite.collabDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-name">{t("admin.invite.name")}</Label>
              <Input
                id="inv-name"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder={t("admin.invite.namePlaceholder")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-email">{t("admin.invite.email")}</Label>
              <Input
                id="inv-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder={t("admin.invite.emailPlaceholder")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-role">{t("admin.invite.role")}</Label>
              <Input
                id="inv-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                placeholder={t("admin.invite.rolePlaceholder")}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setInviteKind(null)}>
              Cancelar
            </Button>
            <Button onClick={submitInvite}>{t("admin.invite.send")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Plan change confirmation */}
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
                      {t("admin.confirm.title", { from: plan.name, to: target.name })}
                    </DialogTitle>
                    <DialogDescription>
                      {t("admin.confirm.includes", { plan: target.name })}
                    </DialogDescription>
                  </DialogHeader>
                  <ul className="grid gap-1.5 rounded-xl bg-muted/50 p-4 text-sm">
                    {planLimits(target).map((l, i) => {
                      const before = planLimits(plan)[i];
                      return (
                        <li key={l} className="flex items-center justify-between gap-2">
                          <span>{l}</span>
                          {before !== l && (
                            <span className="text-xs text-muted-foreground">
                              {t("admin.confirm.before", { value: before.replace(/^Hasta /, "") })}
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
                    {rich(
                      t("admin.confirm.pricing", {
                        seats,
                        fromPrice: fmtUsd(q.fromPrice),
                        from: plan.name,
                        nextAmount: fmtUsd(q.nextAmount),
                        to: target.name,
                      }),
                    )}
                  </p>
                  {up ? (
                    <div className="space-y-2 text-sm">
                      <p>
                        {rich(
                          t("admin.confirm.upCycle", {
                            start: fmtDate(q.cycle.start),
                            next: fmtDate(q.cycle.next),
                            daysLeft: q.cycle.daysLeft,
                            totalDays: q.cycle.totalDays,
                          }),
                        )}
                      </p>
                      <div className="rounded-xl border-2 border-ciruela p-4">
                        <p>{rich(t("admin.confirm.upCharge", { method: methodLabel }))}</p>
                        <p className="mt-1 font-display text-3xl font-extrabold">
                          {fmtUsd(q.amount)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("admin.confirm.upFormula", {
                            nextAmount: fmtUsd(q.nextAmount),
                            fromPrice: fmtUsd(q.fromPrice),
                            daysLeft: q.cycle.daysLeft,
                            totalDays: q.cycle.totalDays,
                          })}
                          {local(q.amount)}
                        </p>
                      </div>
                      <p className="text-muted-foreground">
                        {t("admin.confirm.upAfter", {
                          next: fmtDate(q.cycle.next),
                          nextAmount: fmtUsd(q.nextAmount),
                          local: local(q.nextAmount),
                        })}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 text-sm">
                      <p>
                        {rich(
                          t("admin.confirm.downApply", {
                            date: fmtDate(q.effective),
                            plan: plan.name,
                          }),
                        )}
                      </p>
                      <p>
                        {rich(
                          t("admin.confirm.downCharge", {
                            date: fmtDate(q.effective),
                            amount: fmtUsd(q.nextAmount),
                            method: methodLabel,
                            local: local(q.nextAmount),
                          }),
                        )}
                      </p>
                      {overLimit && (
                        <p className="rounded-xl bg-rosa/25 p-3">
                          {t("admin.confirm.overLimit", {
                            date: fmtDate(q.effective),
                            plan: target.name,
                            admins,
                            max: target.admins,
                          })}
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
                        ? t("admin.confirm.acceptUp", { amount: fmtUsd(q.amount) })
                        : t("admin.confirm.acceptDown", {
                            plan: target.name,
                            date: fmtDate(q.effective),
                          })}
                    </span>
                  </label>
                  <DialogFooter className="gap-2">
                    <Button variant="ghost" onClick={() => setTarget(null)}>
                      Cancelar
                    </Button>
                    <Button disabled={!accepted} onClick={confirmChange}>
                      {up
                        ? t("admin.confirm.payButton", { amount: fmtUsd(q.amount) })
                        : t("admin.confirm.scheduleButton")}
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
            <DialogTitle className="uppercase tracking-tight">{t("admin.plans.title")}</DialogTitle>
            <DialogDescription>{t("admin.plans.description", { seats })}</DialogDescription>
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
                    <span className="text-xs text-muted-foreground">
                      {t("admin.plans.perMonth")}
                    </span>
                  </div>
                  <ul className="mt-3 flex-1 space-y-1 text-xs">
                    {planLimits(p).map((l) => (
                      <li key={l}>· {l}</li>
                    ))}
                  </ul>
                  {billing?.scheduled?.planId === p.id && (
                    <p className="mt-2 text-xs font-semibold text-primary">
                      {t("admin.plans.scheduledFrom", { date: fmtDate(billing.scheduled.on) })}
                    </p>
                  )}
                  <Button
                    className="mt-4 w-full"
                    variant={current ? "outline" : "default"}
                    disabled={current}
                    onClick={() => choosePlan(p)}
                  >
                    {current
                      ? t("admin.plans.current")
                      : priceFor(p, seats) > priceFor(plan, seats)
                        ? t("admin.plans.upgrade")
                        : t("admin.plans.downgrade")}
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

const MEMBER_ROLES: MemberRole[] = ["owner", "admin", "leader", "member"];
// Mirrors src/server/invitations/roles.ts (server code cannot be imported here).
const grantable = (actor: MemberRole | undefined): MemberRole[] =>
  actor === "owner" ? MEMBER_ROLES : actor === "admin" ? MEMBER_ROLES.slice(1) : [];

/** Real organization members and invitations, backed by Supabase through server functions. */
function UsersAndInvitations() {
  const { t } = useT();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invites, setInvites] = useState<InvitationRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "error">("loading");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("member");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);

  const reload = async () => {
    try {
      const [m, i] = await Promise.all([fetchMembers(), fetchInvitations()]);
      setMembers(m);
      setInvites(i);
      setState("ready");
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setState(code === "unauthenticated" || code === "forbidden" ? "unavailable" : "error");
    }
  };
  useEffect(() => {
    void reload();
  }, []);

  const me = members.find((m) => m.isSelf);
  const roles = grantable(me?.role);
  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      await reload();
    } catch {
      toast.error(t("admin.members.toasts.error"));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      toast.error(t("admin.members.toasts.invalidEmail"));
      return;
    }
    void run(
      async () => {
        const res = await createInvitationFn({ data: { email: value, role } });
        setLink({ email: value, url: res.link });
        setEmail("");
      },
      t("admin.members.toasts.created", { email: value }),
    );
  };
  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link.url);
    toast.success(t("admin.members.copied"));
  };
  const roleLabel = (r: MemberRole) => t(`admin.members.roles.${r}`);

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="h-6 w-1 rounded-full" style={{ background: VIOLET }} />
        <h2 className="text-lg font-bold uppercase tracking-tight">{t("admin.members.title")}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{t("admin.members.subtitle")}</p>
      {state === "loading" ? null : state !== "ready" ? (
        <Card className="border-dashed p-4 text-sm text-muted-foreground">
          {state === "unavailable" ? t("admin.members.unavailable") : t("admin.members.loadError")}
        </Card>
      ) : (
        <>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-3">{t("admin.members.colName")}</th>
                  <th className="p-3">{t("admin.members.colEmail")}</th>
                  <th className="p-3">{t("admin.members.colRole")}</th>
                  <th className="p-3">{t("admin.members.colStatus")}</th>
                  <th className="p-3 text-right">{t("admin.members.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {members.length ? null : (
                  <tr>
                    <td colSpan={5} className="p-3 text-muted-foreground">
                      {t("admin.members.empty")}
                    </td>
                  </tr>
                )}
                {members.map((m) => {
                  const name = [m.firstName, m.lastName].filter(Boolean).join(" ");
                  const locked = m.isSelf || (m.role === "owner" && me?.role !== "owner");
                  return (
                    <tr key={m.membershipId} className="border-b last:border-0">
                      <td className="p-3 font-medium">
                        {name || t("admin.members.noName")}
                        {m.isSelf ? (
                          <Badge variant="secondary" className="ml-2">
                            {t("admin.members.you")}
                          </Badge>
                        ) : null}
                      </td>
                      <td className="p-3 text-muted-foreground">{m.email ?? "-"}</td>
                      <td className="p-3">
                        {locked ? (
                          roleLabel(m.role)
                        ) : (
                          <Select
                            value={m.role}
                            disabled={busy}
                            onValueChange={(v) =>
                              run(
                                () =>
                                  changeMemberRoleFn({
                                    data: { membershipId: m.membershipId, role: v as MemberRole },
                                  }),
                                t("admin.members.toasts.roleChanged"),
                              )
                            }
                          >
                            <SelectTrigger className="h-8 w-40">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {roles.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {roleLabel(r)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </td>
                      <td className="p-3">
                        <Badge variant={m.status === "active" ? "secondary" : "outline"}>
                          {t(`admin.members.status.${m.status}`)}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        {locked ? null : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              run(
                                () =>
                                  suspendMemberFn({
                                    data: {
                                      membershipId: m.membershipId,
                                      suspended: m.status === "active",
                                    },
                                  }),
                                m.status === "active"
                                  ? t("admin.members.toasts.suspended")
                                  : t("admin.members.toasts.reactivated"),
                              )
                            }
                          >
                            {m.status === "active"
                              ? t("admin.members.suspend")
                              : t("admin.members.reactivate")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="space-y-3 p-5">
              <div>
                <h3 className="font-semibold">{t("admin.members.inviteTitle")}</h3>
                <p className="text-xs text-muted-foreground">{t("admin.members.inviteHint")}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <div className="space-y-1.5">
                  <Label htmlFor="member-invite-email">{t("admin.members.email")}</Label>
                  <Input
                    id="member-invite-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("admin.members.role")}</Label>
                  <Select value={role} onValueChange={(v) => setRole(v as MemberRole)}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => (
                        <SelectItem key={r} value={r}>
                          {roleLabel(r)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button className="gap-1.5" disabled={busy} onClick={submit}>
                <Mail className="h-4 w-4" /> {t("admin.members.invite")}
              </Button>
              {link ? (
                <div className="space-y-1.5 rounded-md border border-dashed p-3">
                  <p className="text-xs text-muted-foreground">
                    {t("admin.members.linkReady", { email: link.email })}
                  </p>
                  <div className="flex gap-2">
                    <Input readOnly value={link.url} onFocus={(e) => e.target.select()} />
                    <Button variant="secondary" onClick={copy}>
                      {t("admin.members.copy")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </Card>

            <Card className="space-y-3 p-5">
              <h3 className="font-semibold">{t("admin.members.pending")}</h3>
              {invites.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("admin.members.noPending")}</p>
              ) : (
                <ul className="divide-y">
                  {invites.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{i.email}</p>
                        <p className="text-xs text-muted-foreground">
                          {roleLabel(i.role)} ·{" "}
                          {t("admin.members.expires", { date: fmtDate(i.expiresAt.slice(0, 10)) })}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => revokeInvitationFn({ data: { id: i.id } }),
                            t("admin.members.toasts.revoked"),
                          )
                        }
                      >
                        {t("admin.members.revoke")}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </section>
  );
}
