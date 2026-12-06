/**
 * Onboarding health panel (B20 T7). Every read is a security definer RPC that checks
 * onboarding:view (participation: onboarding or analytics view) and hides the signal,
 * reasons and autonomy without onboarding:edit. Never answers or comments here.
 */
import { isPulseAudience } from "@/lib/onboarding-pulses/catalog";
import { PULSE_STATUSES, type PulseStatus } from "@/lib/onboarding-pulses/types";
import {
  RISK_REASONS,
  type DigestStatus,
  type HealthPerson,
  type OnboardingHealth,
  type PulseParticipation,
  type RiskLevel,
  type RiskReason,
} from "@/lib/onboarding-health/types";
import { failDb, type PeopleContext } from "../people/context";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type Raw = Record<string, unknown>;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const textOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
const list = (v: unknown): Raw[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Raw[]) : [];
const isLevel = (v: unknown): v is RiskLevel => v === "ok" || v === "watch" || v === "at_risk";
const isReason = (v: unknown): v is RiskReason => (RISK_REASONS as readonly unknown[]).includes(v);
const isStatus = (v: unknown): v is PulseStatus =>
  (PULSE_STATUSES as readonly unknown[]).includes(v);

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, { p_org: ctx.orgId, ...args });
  if (error) failDb(error, fn);
  return data as T;
}

function toPerson(p: Raw, canSeeSignal: boolean): HealthPerson {
  const risk = obj(p.risk);
  return {
    employeeId: text(p.employeeId),
    name: text(p.name),
    departmentName: textOrNull(p.departmentName),
    hireDate: text(p.hireDate),
    stage: text(p.stage),
    day: num(p.day),
    overdueCount: num(p.overdueCount),
    buddyName: textOrNull(p.buddyName),
    buddyOnTime: typeof p.buddyOnTime === "boolean" ? p.buddyOnTime : null,
    pulses: list(p.pulses).flatMap((x) =>
      isPulseAudience(x.audience) && isStatus(x.status)
        ? [
            {
              audience: x.audience,
              offsetDays: num(x.offsetDays),
              status: x.status,
              invitationId: textOrNull(x.invitationId),
            },
          ]
        : [],
    ),
    // Defense in depth: never map the signal when the RPC says the caller cannot see it.
    risk:
      canSeeSignal && isLevel(risk.level)
        ? {
            level: risk.level,
            reasons: Array.isArray(risk.reasons) ? risk.reasons.filter(isReason) : [],
            since: textOrNull(risk.since),
          }
        : null,
  };
}

export function toHealth(raw: unknown): OnboardingHealth {
  const r = obj(raw);
  const canSeeSignal = r.canSeeSignal === true;
  const w = obj(r.window);
  const k = obj(r.kpis);
  const rate = obj(k.responseRate);
  const att = obj(k.attention);
  const exits = obj(k.earlyExits);
  const ttc = obj(r.timeToComplete);
  const aut = obj(r.autonomy);
  return {
    window: { from: text(w.from), to: text(w.to), days: num(w.days, 90) },
    kpis: {
      hires: num(k.hires),
      hiresWithOverdue: num(k.hiresWithOverdue),
      overdueTasks: num(k.overdueTasks),
      noWorkEmail: num(k.noWorkEmail),
      responseRate: {
        new_hire: numOrNull(rate.new_hire),
        buddy: numOrNull(rate.buddy),
        manager: numOrNull(rate.manager),
      },
      buddyOnTimePct: numOrNull(k.buddyOnTimePct),
      medianDaysToComplete: numOrNull(k.medianDaysToComplete),
      attention:
        canSeeSignal && k.attention ? { watch: num(att.watch), atRisk: num(att.atRisk) } : null,
      earlyExits: {
        count: num(exits.count),
        flaggedBefore: canSeeSignal ? numOrNull(exits.flaggedBefore) : null,
      },
    },
    overdueByArea: list(r.overdueByArea).map((a) => ({
      area: textOrNull(a.area),
      buddy: a.buddy === true,
      count: num(a.count),
      hires: num(a.hires),
    })),
    overdueByDepartment: list(r.overdueByDepartment).map((d) => ({
      departmentId: textOrNull(d.departmentId),
      name: textOrNull(d.name),
      count: num(d.count),
      hires: num(d.hires),
    })),
    timeToComplete: {
      byDepartment: list(ttc.byDepartment).map((d) => ({
        departmentId: textOrNull(d.departmentId),
        name: textOrNull(d.name),
        n: num(d.n),
        median: num(d.median),
      })),
      byCohort: list(ttc.byCohort).map((c) => ({
        month: text(c.month),
        n: num(c.n),
        median: num(c.median),
      })),
    },
    autonomy:
      canSeeSignal && r.autonomy
        ? {
            by30: num(aut.by30),
            by90: num(aut.by90),
            notBy90: num(aut.notBy90),
            noData: num(aut.noData),
          }
        : null,
    buddies: list(r.buddies).map((b) => ({
      buddyEmployeeId: text(b.buddyEmployeeId),
      name: text(b.name),
      load: num(b.load),
      compliancePct: numOrNull(b.compliancePct),
    })),
    people: list(r.people).map((p) => toPerson(p, canSeeSignal)),
    canSeeSignal,
  };
}

export async function getOnboardingHealth(
  ctx: Ctx,
  departmentId?: string,
): Promise<OnboardingHealth> {
  return toHealth(
    await rpc(ctx, "onboarding_health", departmentId ? { p_department: departmentId } : {}),
  );
}

export async function getDigestStatus(ctx: Ctx): Promise<DigestStatus> {
  const r = obj(await rpc(ctx, "onboarding_digest_status", {}));
  return { subscribed: r.subscribed === true, recipients: num(r.recipients) };
}

export async function setDigestSubscription(ctx: Ctx, enabled: boolean): Promise<DigestStatus> {
  await rpc(ctx, "set_onboarding_digest_subscription", { p_enabled: enabled, p_ip: ctx.ip });
  return getDigestStatus(ctx);
}

export function toParticipation(raw: unknown): PulseParticipation {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  return {
    invited: num(r.invited),
    responded: num(r.responded),
    groups: list(r.groups).map((g) => ({
      audience: text(g.audience),
      stage: text(g.stage),
      invited: num(g.invited),
      responded: num(g.responded),
      rate: num(g.rate),
    })),
  };
}

export async function getPulseParticipation(
  ctx: Ctx,
  from: string,
  to: string,
): Promise<PulseParticipation> {
  return toParticipation(
    await rpc(ctx, "onboarding_pulse_participation", { p_from: from, p_to: to }),
  );
}
