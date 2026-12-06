/**
 * Onboarding pulses with a session (B20 T4). Settings are read through RLS (onboarding:view);
 * everything else is a security definer RPC that checks the permission again. Individual
 * answers only through `onboarding_pulse_responses_for`, which audits the read in the same
 * transaction (with the caller's IP).
 */
import type { PulseSettingsPatch } from "@/lib/onboarding-pulses/schemas";
import {
  DEFAULT_PULSE_SETTINGS,
  PULSE_STATUSES,
  type EmployeePulseStatus,
  type PulseResponse,
  type PulseSettings,
  type PulseStatus,
  type PulseStatusItem,
} from "@/lib/onboarding-pulses/types";
import { isPulseAudience, isPulseStage, type PulseQuestion } from "@/lib/onboarding-pulses/catalog";
import { failDb, type PeopleContext } from "../people/context";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type Raw = Record<string, unknown>;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const textOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const nums = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
const list = (v: unknown): Raw[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Raw[]) : [];
const isAudience = isPulseAudience;
const isStage = isPulseStage;
const isStatus = (v: unknown): v is PulseStatus =>
  (PULSE_STATUSES as readonly unknown[]).includes(v);

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, { p_org: ctx.orgId, ...args });
  if (error) failDb(error, fn);
  return data as T;
}

export function toSettings(row: Raw | null): PulseSettings {
  if (!row) return DEFAULT_PULSE_SETTINGS;
  return {
    exists: true,
    enabled: row.enabled === true,
    enabledAt: textOrNull(row.enabled_at),
    newHireOffsets: nums(row.new_hire_offsets),
    buddyOffsets: nums(row.buddy_offsets),
    managerOffsets: nums(row.manager_offsets),
    sendHourLocal: num(row.send_hour_local, 10),
    reminderAfterDays: num(row.reminder_after_days, 3),
    windowDays: num(row.window_days, 90),
    overdueEscalationDays: num(row.overdue_escalation_days, 3),
    digestEnabled: row.digest_enabled === true,
    digestHourLocal: num(row.digest_hour_local, 9),
    updatedAt: textOrNull(row.updated_at),
  };
}

export async function getPulseSettings(ctx: Ctx): Promise<PulseSettings> {
  const { data, error } = await ctx.db
    .from("onboarding_pulse_settings")
    .select(
      "enabled, enabled_at, new_hire_offsets, buddy_offsets, manager_offsets, send_hour_local, reminder_after_days, window_days, overdue_escalation_days, digest_enabled, digest_hour_local, updated_at",
    )
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (error) failDb(error, "onboarding_pulse_settings");
  return toSettings((data as Raw | null) ?? null);
}

export async function savePulseSettings(
  ctx: Ctx,
  patch: PulseSettingsPatch,
): Promise<PulseSettings> {
  await rpc(ctx, "save_onboarding_pulse_settings", { p_patch: patch, p_ip: ctx.ip });
  return getPulseSettings(ctx);
}

export function toStatusItem(p: Raw): PulseStatusItem | null {
  if (!isAudience(p.audience) || !isStage(p.stage) || !isStatus(p.status)) return null;
  return {
    invitationId: textOrNull(p.invitationId),
    audience: p.audience,
    offsetDays: num(p.offsetDays),
    stage: p.stage,
    dueOn: textOrNull(p.dueOn),
    status: p.status,
    sentAt: textOrNull(p.sentAt),
    respondedAt: textOrNull(p.respondedAt),
  };
}

export function toStatusList(raw: unknown): EmployeePulseStatus[] {
  return list(raw).map((e) => ({
    employeeId: text(e.employeeId),
    pulses: list(e.pulses).flatMap((p) => toStatusItem(p) ?? []),
  }));
}

export async function getPulseStatus(
  ctx: Ctx,
  employeeId?: string,
): Promise<EmployeePulseStatus[]> {
  return toStatusList(
    await rpc(ctx, "onboarding_pulse_status", employeeId ? { p_employee: employeeId } : {}),
  );
}

function toQuestions(v: unknown): PulseQuestion[] {
  return list(v).flatMap((q): PulseQuestion[] => {
    const type = q.type;
    if (type !== "scale" && type !== "yes_no" && type !== "text") return [];
    return [
      { id: text(q.id), type, text: text(q.text), ...(q.required === true && { required: true }) },
    ];
  });
}

function toAnswers(v: unknown): Record<string, number | boolean | string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, number | boolean | string> = {};
  for (const [k, val] of Object.entries(v as Raw)) {
    if (typeof val === "number" || typeof val === "boolean" || typeof val === "string")
      out[k] = val;
  }
  return out;
}

export function toResponses(raw: unknown): PulseResponse[] {
  return list(raw).flatMap((r): PulseResponse[] => {
    if (!isAudience(r.audience) || !isStage(r.stage)) return [];
    return [
      {
        responseId: text(r.responseId),
        audience: r.audience,
        stage: r.stage,
        offsetDays: num(r.offsetDays),
        submittedAt: text(r.submittedAt),
        respondentName: text(r.respondentName),
        questions: toQuestions(r.questions),
        answers: toAnswers(r.answers),
        attentionReasons: Array.isArray(r.attentionReasons)
          ? r.attentionReasons.filter((x): x is string => typeof x === "string")
          : [],
      },
    ];
  });
}

/** Audited read (onboarding:edit): the RPC writes `onboarding_pulse.responses_viewed`. */
export async function getPulseResponses(ctx: Ctx, employeeId: string): Promise<PulseResponse[]> {
  return toResponses(
    await rpc(ctx, "onboarding_pulse_responses_for", { p_employee: employeeId, p_ip: ctx.ip }),
  );
}

export async function revokePulse(ctx: Ctx, invitationId: string): Promise<{ ok: true }> {
  await rpc(ctx, "revoke_onboarding_pulse", { p_invitation: invitationId, p_ip: ctx.ip });
  return { ok: true };
}
