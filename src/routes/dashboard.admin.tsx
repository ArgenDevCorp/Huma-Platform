import { mailtoHref, SALES_EMAIL, SUPPORT_EMAIL } from "@/lib/humi";
import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { PageTitle } from "@/components/page-title";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  ShieldCheck,
  Pencil,
  Mail,
  Sparkles,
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
import { useActiveOrg, usePayrollModel } from "@/lib/people/hooks";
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
  getInvitationLink as getInvitationLinkFn,
  listInvitations as fetchInvitations,
  resendInvitation as resendInvitationFn,
  revokeInvitation as revokeInvitationFn,
  suspendMember as suspendMemberFn,
  type MemberRole,
} from "@/lib/invitations.functions";
import { useMemberPermissionsMutation, useOrgMembers } from "@/lib/admin/hooks";
import { adminKeys } from "@/lib/admin/queries";
import { compactMatrix } from "@/lib/admin/mapping";
import {
  PERMISSION_PRESETS,
  detectPreset,
  presetMatrix,
  type PermissionPreset,
} from "@/lib/admin/permission-presets";
import {
  ACCESS_LEVELS,
  MATRIX_MODULES,
  adminErrorCode,
  hasMatrix,
  type FullPermissionMatrix,
  type MatrixModule,
  type OrgMemberRow,
} from "@/lib/admin/types";
import type { AccessLevel } from "@/lib/people/types";

export const Route = createFileRoute("/dashboard/admin")({
  head: () => humaHead(translate("admin.meta.title"), translate("admin.meta.description")),
  component: Admin,
});

const VIOLET = "#3A1747";

/** Display keys of the matrix modules (database values → i18n). */
const MODULE_LABEL_KEYS: Record<MatrixModule, string> = {
  home: "admin.modules.home",
  onboarding: "admin.modules.onboarding",
  payroll: "admin.modules.payroll",
  records: "admin.modules.records",
  documents: "admin.modules.documents",
  offboarding: "admin.modules.offboarding",
  calendar: "admin.modules.calendars",
  analytics: "admin.modules.analytics",
  surveys: "admin.modules.surveys",
  templates: "admin.modules.templates",
};

/** Display order of the levels in the matrix (as in the previous design). */
const LEVEL_ORDER: AccessLevel[] = ["view", "edit", "none"];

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

/** Translated message of a rejected server function. */
function errorMessage(error: unknown): string {
  return translate(`admin.apiErrors.${adminErrorCode(error)}`);
}

/** Editable 10-module matrix (same design as the former local dialog). */
function PermissionMatrixEditor({
  value,
  onSet,
  disabled,
}: {
  value: FullPermissionMatrix;
  onSet: (module: MatrixModule, level: AccessLevel) => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  return (
    <div className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
      {MATRIX_MODULES.map((m) => (
        <div
          key={m}
          className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5"
        >
          <span className="text-sm font-medium">{t(MODULE_LABEL_KEYS[m])}</span>
          <div className="flex gap-1" role="radiogroup" aria-label={t(MODULE_LABEL_KEYS[m])}>
            {LEVEL_ORDER.filter((l) => ACCESS_LEVELS.includes(l)).map((lvl) => (
              <button
                key={lvl}
                type="button"
                role="radio"
                aria-checked={value[m] === lvl}
                disabled={disabled}
                onClick={() => onSet(m, lvl)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  value[m] === lvl
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {t(`admin.permLevels.${lvl}`)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Preset selector that fills the matrix; editing the matrix by hand switches to "custom". */
function PresetSelect({
  preset,
  onChange,
}: {
  preset: PermissionPreset;
  onChange: (preset: PermissionPreset) => void;
}) {
  const { t } = useT();
  return (
    <Select value={preset} onValueChange={(v) => onChange(v as PermissionPreset)}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PERMISSION_PRESETS.map((p) => (
          <SelectItem key={p} value={p}>
            {t(`admin.members.presets.${p}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Admin() {
  const { t } = useT();
  const [planId, setPlanId] = useState<Plan["id"]>("pro");
  const today = new Date().toLocaleDateString("sv-SE");
  const [billing, setBilling] = useState<Billing | null>(null);
  const [fx, setFx] = useState<FxRates | null>(null);
  // The price depends on the payroll's active employees (server roster).
  const seats = usePayrollModel().active.length;
  // Admin count for the plan limits (B7 moves the limits to the server).
  const membersQuery = useOrgMembers();
  const members = membersQuery.data ?? [];
  const adminCount = members.filter((m) => !hasMatrix(m.role)).length;
  const collabCount = members.length - adminCount;
  useEffect(() => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);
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
  const [planModalOpen, setPlanModalOpen] = useState(false);

  return (
    <div className="space-y-8">
      <div>
        <PageTitle>{t("admin.title")}</PageTitle>
        <p className="text-sm text-muted-foreground">{t("admin.subtitle")}</p>
      </div>

      <UsersAndInvitations
        members={members}
        state={
          membersQuery.isPending
            ? "loading"
            : membersQuery.isError
              ? ["unauthenticated", "forbidden"].includes(adminErrorCode(membersQuery.error))
                ? "unavailable"
                : "error"
              : "ready"
        }
        adminCount={adminCount}
        adminLimit={plan.admins}
        planName={plan.name}
      />

      {membersQuery.isSuccess && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-dashed p-4">
          <div>
            <p className="text-sm">
              {rich(
                t("admin.planSummary", {
                  plan: plan.name,
                  admins: adminCount,
                  max: plan.admins,
                  collabs: collabCount,
                }),
              )}
            </p>
            <p className="text-xs text-muted-foreground">{t("admin.planSummaryHint")}</p>
          </div>
          <Button variant="outline" className="gap-1.5" onClick={() => setPlanModalOpen(true)}>
            <Sparkles className="h-4 w-4" /> {t("admin.actions.changePlan")}
          </Button>
        </Card>
      )}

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
                    {t("admin.billing.changeMethodTo", { email: SUPPORT_EMAIL })}
                  </p>
                </Card>
              </div>
              {needsEnterprise(seats) && (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-celeste bg-celeste/25 p-4">
                  <p className="text-sm">{rich(t("admin.billing.enterprise", { seats }))}</p>
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={mailtoHref(
                        SALES_EMAIL,
                        t("admin.billing.enterpriseMailSubject"),
                        t("admin.billing.enterpriseMailBody", { seats }),
                      )}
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
            <p className="text-sm text-muted-foreground">{SUPPORT_EMAIL}</p>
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
              <a href={mailtoHref(SUPPORT_EMAIL)}>
                <Mail className="h-4 w-4" /> {t("admin.help.email")}
              </a>
            </Button>
          </div>
        </Card>
      </section>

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
              const admins = adminCount;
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

/** Real organization members (one table) and invitations, backed by the server. */
function UsersAndInvitations({
  members,
  state,
  adminCount,
  adminLimit,
  planName,
}: {
  members: OrgMemberRow[];
  state: "loading" | "ready" | "unavailable" | "error";
  adminCount: number;
  adminLimit: number;
  planName: string;
}) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const invitesKey = [...adminKeys.all(orgId), "invitations"] as const;
  const invitesQuery = useQuery({
    queryKey: invitesKey,
    queryFn: () => fetchInvitations(),
    enabled: state === "ready",
  });
  const invites = invitesQuery.data ?? [];
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("member");
  const [inviteMatrix, setInviteMatrix] = useState<FullPermissionMatrix>(() =>
    presetMatrix("read_only"),
  );
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ email: string; url: string; sent: boolean } | null>(null);
  const [editing, setEditing] = useState<OrgMemberRow | null>(null);
  const [draft, setDraft] = useState<FullPermissionMatrix>(() => presetMatrix("custom"));
  const savePermissions = useMemberPermissionsMutation();

  const reload = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: adminKeys.members(orgId) }),
      qc.invalidateQueries({ queryKey: invitesKey }),
    ]);

  const me = members.find((m) => m.isSelf);
  const roles = grantable(me?.role);
  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      await reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const choosePreset = (p: PermissionPreset) => setInviteMatrix((prev) => presetMatrix(p, prev));
  const submit = () => {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      toast.error(t("admin.members.toasts.invalidEmail"));
      return;
    }
    // Plan limit on admins stays local until B7.
    if (!hasMatrix(role) && adminCount >= adminLimit) {
      toast.error(t("admin.toasts.adminLimit", { plan: planName, max: adminLimit }));
      return;
    }
    void run(
      async () => {
        const res = await createInvitationFn({
          data: {
            email: value,
            role,
            ...(hasMatrix(role) ? { permissions: compactMatrix(inviteMatrix) } : {}),
          },
        });
        setLink({ email: value, url: res.link, sent: res.emailQueued });
        setEmail("");
      },
      t("admin.members.toasts.createdSent", { email: value }),
    );
  };
  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link.url);
    toast.success(t("admin.members.copied"));
  };
  /** Invitation errors that have their own message; the rest use the generic admin ones. */
  const inviteError = (e: unknown) => {
    const code = e instanceof Error ? e.message : "";
    if (code === "rateLimited") return t("admin.members.toasts.resendLimited");
    if (code === "notDerivable") return t("admin.members.toasts.linkUnavailable");
    return errorMessage(e);
  };
  const resend = async (id: string) => {
    setBusy(true);
    try {
      await resendInvitationFn({ data: { id } });
      toast.success(t("admin.members.toasts.resent"));
    } catch (e) {
      toast.error(inviteError(e));
    } finally {
      setBusy(false);
    }
  };
  const copyPending = async (id: string) => {
    setBusy(true);
    try {
      const res = await getInvitationLinkFn({ data: { id } });
      await navigator.clipboard.writeText(res.link);
      toast.success(t("admin.members.copied"));
    } catch (e) {
      toast.error(inviteError(e));
    } finally {
      setBusy(false);
    }
  };
  const openPermissions = (m: OrgMemberRow) => {
    if (!m.permissions) return;
    setEditing(m);
    setDraft({ ...m.permissions });
  };
  const memberName = (m: OrgMemberRow) =>
    [m.firstName, m.lastName].filter(Boolean).join(" ") || m.email || t("admin.members.noName");
  const save = () => {
    if (!editing) return;
    const target = editing;
    savePermissions.mutate(
      { membershipId: target.membershipId, permissions: compactMatrix(draft) },
      {
        onSuccess: () => {
          toast.success(t("admin.toasts.permsUpdated", { name: memberName(target) }));
          setEditing(null);
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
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
                  <th className="p-3">{t("admin.members.colAccess")}</th>
                  <th className="p-3 text-right">{t("admin.members.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {members.length ? null : (
                  <tr>
                    <td colSpan={6} className="p-3 text-muted-foreground">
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
                      <td className="p-3">
                        {m.permissions ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1"
                            disabled={busy}
                            onClick={() => openPermissions(m)}
                          >
                            <Pencil className="h-3 w-3" /> {t("admin.card.perms")}
                          </Button>
                        ) : (
                          <Badge className="gap-1" style={{ background: "#A9C9EE", color: VIOLET }}>
                            <ShieldCheck className="h-3 w-3" /> {t("admin.members.fullAccess")}
                          </Badge>
                        )}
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
                <p className="text-xs text-muted-foreground">{t("admin.members.inviteHintMail")}</p>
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
              {hasMatrix(role) ? (
                <div className="space-y-2">
                  <div className="space-y-1.5">
                    <Label>{t("admin.members.initialPerms")}</Label>
                    <PresetSelect preset={detectPreset(inviteMatrix)} onChange={choosePreset} />
                    <p className="text-xs text-muted-foreground">
                      {t("admin.members.initialPermsHint")}
                    </p>
                  </div>
                  <PermissionMatrixEditor
                    value={inviteMatrix}
                    disabled={busy}
                    onSet={(m, lvl) => setInviteMatrix((prev) => ({ ...prev, [m]: lvl }))}
                  />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t("admin.members.fullAccessHint")}</p>
              )}
              <Button className="gap-1.5" disabled={busy} onClick={submit}>
                <Mail className="h-4 w-4" /> {t("admin.members.inviteSend")}
              </Button>
              {link ? (
                <div className="space-y-1.5 rounded-md border border-dashed p-3">
                  <p className="text-xs text-muted-foreground">
                    {link.sent
                      ? t("admin.members.linkReadySent", { email: link.email })
                      : t("admin.members.linkReady", { email: link.email })}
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
                        {i.derivable ? null : (
                          <p className="text-xs text-muted-foreground">
                            {t("admin.members.legacyLink")}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {i.derivable ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void copyPending(i.id)}
                            >
                              {t("admin.members.copyLink")}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void resend(i.id)}
                            >
                              {t("admin.members.resend")}
                            </Button>
                          </>
                        ) : null}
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
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      {/* Permission matrix by module (leader/member only) */}
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v && !savePermissions.isPending) setEditing(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-tight">
              {t("admin.permsDialog.title")}
            </DialogTitle>
            <DialogDescription>
              {editing ? memberName(editing) : null}
              {editing?.email ? ` · ${editing.email}` : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>{t("admin.members.preset")}</Label>
            <PresetSelect
              preset={detectPreset(draft)}
              onChange={(p) => setDraft((prev) => presetMatrix(p, prev))}
            />
          </div>
          <PermissionMatrixEditor
            value={draft}
            onSet={(m, lvl) => setDraft((prev) => ({ ...prev, [m]: lvl }))}
            disabled={savePermissions.isPending}
          />
          <DialogFooter className="gap-2">
            <Button
              variant="ghost"
              disabled={savePermissions.isPending}
              onClick={() => setEditing(null)}
            >
              {t("admin.members.cancel")}
            </Button>
            <Button disabled={savePermissions.isPending} onClick={save}>
              {t("admin.permsDialog.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
