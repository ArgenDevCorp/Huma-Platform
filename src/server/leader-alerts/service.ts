/**
 * Leader alerts (B13 part C). Reads go through RLS with the user's token
 * (`leader_alert_settings` / `leader_alert_log`: owner/admin); writes are the RPCs
 * `save_leader_alert_setting`, `set_org_probation_months` (owner/admin) and
 * `set_employee_probation_end` (records or payroll edit), which check the permission again.
 * `runLeaderAlerts` is for the cron only (service role).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import enLeader from "@/locales/en/leaderAlerts";
import esLeader from "@/locales/es/leaderAlerts";
import { PeopleError, failDb, type PeopleContext } from "../people/context";
import { createAdminClient } from "../supabase";
import {
  LEADER_CATALOG_KEY,
  LEADER_MILESTONES,
  isLeaderMilestone,
  toLeaderSettings,
  type LeaderAlertLogEntry,
  type LeaderAlertPatch,
  type LeaderAlertTemplateOption,
  type LeaderAlertsView,
  type LeaderMilestone,
} from "@/lib/leader-alerts/model";

type Raw = Record<string, unknown>;

export type LeaderTemplateChoice = { templateId: string } | { sourceKey: string } | null;

export type SaveLeaderAlertInput = {
  milestone: LeaderMilestone;
  enabled?: boolean;
  leadDays?: number;
  sendHourLocal?: number;
  template?: LeaderTemplateChoice;
};

const isAdmin = (ctx: PeopleContext) => ctx.role === "owner" || ctx.role === "admin";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Milestone of a leader catalog key (`leader_<milestone>`), or null. */
export function catalogMilestone(sourceKey: string): LeaderMilestone | null {
  const found = LEADER_MILESTONES.find((m) => LEADER_CATALOG_KEY[m] === sourceKey);
  return found ?? null;
}

/** Company templates (live), then the leader catalog entries not copied yet. */
export function leaderTemplateOptions(rows: Raw[]): LeaderAlertTemplateOption[] {
  const live = rows.filter((r) => r.archived_at == null && typeof r.id === "string");
  const used = new Set(live.map((r) => r.source_key).filter((k) => typeof k === "string"));
  const catalog = LEADER_MILESTONES.filter((m) => !used.has(LEADER_CATALOG_KEY[m])).map((m) => ({
    templateId: null,
    sourceKey: LEADER_CATALOG_KEY[m],
    name: `${esLeader.title}: ${esLeader.milestones[m]}`,
  }));
  return [
    ...live.map((r) => ({
      templateId: str(r.id),
      sourceKey: typeof r.source_key === "string" ? r.source_key : null,
      name: str(r.name),
    })),
    ...catalog,
  ];
}

export function toLeaderPatch(
  input: SaveLeaderAlertInput,
  templateId?: string | null,
): LeaderAlertPatch {
  const patch: LeaderAlertPatch = {};
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  if (input.leadDays !== undefined) patch.leadDays = input.leadDays;
  if (input.sendHourLocal !== undefined) patch.sendHourLocal = input.sendHourLocal;
  if (templateId !== undefined) patch.templateId = templateId;
  return patch;
}

export function toLogEntries(rows: Raw[], names: Map<string, string>): LeaderAlertLogEntry[] {
  return rows
    .filter((r) => isLeaderMilestone(r.milestone))
    .map((r) => ({
      id: str(r.id),
      milestone: r.milestone as LeaderMilestone,
      milestoneOn: str(r.milestone_on),
      sentAt: str(r.sent_at),
      employeeName: names.get(str(r.employee_id)) ?? null,
      managerName: names.get(str(r.manager_employee_id)) ?? null,
    }));
}

export async function getLeaderAlerts(ctx: PeopleContext): Promise<LeaderAlertsView> {
  if (!isAdmin(ctx)) throw new PeopleError("forbidden");
  const [settings, templates, org, log, summary] = await Promise.all([
    ctx.db
      .from("leader_alert_settings")
      .select("milestone, enabled, lead_days, send_hour_local, template_id")
      .eq("organization_id", ctx.orgId)
      .returns<Raw[]>(),
    ctx.db
      .from("email_templates")
      .select("id, source_key, name, archived_at")
      .eq("organization_id", ctx.orgId)
      .is("archived_at", null)
      .order("name")
      .limit(500)
      .returns<Raw[]>(),
    ctx.db.from("organizations").select("probation_months").eq("id", ctx.orgId).maybeSingle<Raw>(),
    ctx.db
      .from("leader_alert_log")
      .select("id, employee_id, manager_employee_id, milestone, milestone_on, sent_at")
      .eq("organization_id", ctx.orgId)
      .order("sent_at", { ascending: false })
      .limit(20)
      .returns<Raw[]>(),
    ctx.db.rpc("leader_alert_summary", { p_org: ctx.orgId }),
  ]);
  if (settings.error) failDb(settings.error, "leader_alert_settings");
  if (templates.error) failDb(templates.error, "leader_alerts.templates");
  if (org.error) failDb(org.error, "leader_alerts.organization");
  if (log.error) failDb(log.error, "leader_alert_log");
  if (summary.error) failDb(summary.error, "leader_alert_summary");

  const logRows = log.data ?? [];
  const ids = [
    ...new Set(
      logRows.flatMap((r) => [str(r.employee_id), str(r.manager_employee_id)]).filter(Boolean),
    ),
  ];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data, error } = await ctx.db
      .from("employees")
      .select("id, full_name")
      .eq("organization_id", ctx.orgId)
      .in("id", ids)
      .returns<Raw[]>();
    if (error) failDb(error, "leader_alerts.names");
    for (const r of data ?? []) names.set(str(r.id), str(r.full_name));
  }
  const s = (summary.data ?? {}) as Raw;
  const months = org.data?.probation_months;
  return {
    timezone: ctx.timezone,
    probationMonths: typeof months === "number" ? months : 6,
    settings: toLeaderSettings(settings.data ?? []),
    templates: leaderTemplateOptions(templates.data ?? []),
    withoutLeaderMail: typeof s.withoutLeaderMail === "number" ? s.withoutLeaderMail : 0,
    activePeople: typeof s.active === "number" ? s.active : 0,
    recent: toLogEntries(logRows, names),
  };
}

/** Id of the company's live copy of a leader catalog entry, copying it if needed. */
async function adoptLeaderCatalog(ctx: PeopleContext, sourceKey: string): Promise<string> {
  const milestone = catalogMilestone(sourceKey);
  if (!milestone) throw new PeopleError("not_found");
  const { data: existing, error: readError } = await ctx.db
    .from("email_templates")
    .select("id")
    .eq("organization_id", ctx.orgId)
    .eq("source_key", sourceKey)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .returns<Raw[]>();
  if (readError) failDb(readError, "leader_alerts.adopt.read");
  const found = existing?.[0];
  if (found && typeof found.id === "string") return found.id;
  // The copy is written in the organization's language (the mail goes out in that language).
  const { data: org, error: orgError } = await ctx.db
    .from("organizations")
    .select("locale")
    .eq("id", ctx.orgId)
    .maybeSingle<Raw>();
  if (orgError) failDb(orgError, "leader_alerts.adopt.locale");
  const catalog = org?.locale === "en" ? enLeader : esLeader;
  const mail = catalog.mail[milestone];
  const { data, error } = await ctx.db.rpc("copy_email_template", {
    p_org: ctx.orgId,
    p_source_key: sourceKey,
    p_fields: {
      name: `${catalog.title}: ${catalog.milestones[milestone]}`,
      subject: mail.subject,
      body: mail.body,
    },
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "leader_alerts.adopt.copy");
  if (typeof data !== "string") throw new PeopleError("failed");
  return data;
}

export async function saveLeaderAlert(
  ctx: PeopleContext,
  input: SaveLeaderAlertInput,
): Promise<LeaderAlertsView> {
  if (!isAdmin(ctx)) throw new PeopleError("forbidden");
  let templateId: string | null | undefined;
  if (input.template === null) templateId = null;
  else if (input.template && "templateId" in input.template) {
    templateId = input.template.templateId;
  } else if (input.template) templateId = await adoptLeaderCatalog(ctx, input.template.sourceKey);
  const patch = toLeaderPatch(input, templateId);
  if (Object.keys(patch).length === 0) throw new PeopleError("invalid");
  const { error } = await ctx.db.rpc("save_leader_alert_setting", {
    p_org: ctx.orgId,
    p_milestone: input.milestone,
    p_patch: patch,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "save_leader_alert_setting");
  return getLeaderAlerts(ctx);
}

export async function setProbationMonths(
  ctx: PeopleContext,
  months: number,
): Promise<LeaderAlertsView> {
  if (!isAdmin(ctx)) throw new PeopleError("forbidden");
  const { error } = await ctx.db.rpc("set_org_probation_months", {
    p_org: ctx.orgId,
    p_months: months,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "set_org_probation_months");
  return getLeaderAlerts(ctx);
}

export async function getEmployeeProbation(
  ctx: PeopleContext,
  employeeId: string,
): Promise<{ probationEndOn: string | null }> {
  const { data, error } = await ctx.db
    .from("employees")
    .select("probation_end_on")
    .eq("organization_id", ctx.orgId)
    .eq("id", employeeId)
    .maybeSingle<Raw>();
  if (error) failDb(error, "leader_alerts.probation.read");
  if (!data) throw new PeopleError("not_found");
  return {
    probationEndOn: typeof data.probation_end_on === "string" ? data.probation_end_on : null,
  };
}

export async function setEmployeeProbation(
  ctx: PeopleContext,
  employeeId: string,
  date: string | null,
): Promise<{ probationEndOn: string | null }> {
  const { error } = await ctx.db.rpc("set_employee_probation_end", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_date: date,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "set_employee_probation_end");
  return { probationEndOn: date };
}

/** Cron only (service role). Returns how many mails were enqueued. */
export async function runLeaderAlerts(
  now: Date,
  db: SupabaseClient = createAdminClient(),
): Promise<number> {
  const { data, error } = await db.rpc("run_leader_alerts", { p_now: now.toISOString() });
  if (error) {
    console.error("leader_alerts: run failed", error.code);
    throw new Error("leader_alerts_failed");
  }
  return typeof data === "number" ? data : 0;
}
