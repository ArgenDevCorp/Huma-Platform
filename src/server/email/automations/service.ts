/**
 * Mail automations (B4 T6). Reads go through RLS with the user's token
 * (`email_automations`: owner/admin; `email_member_subscriptions`: own rows); writes are the
 * T1 RPCs `save_email_automation` (owner/admin) and `set_email_subscription`
 * (onboarding:view), which check the permission again. `runAutomations` is for the cron only
 * (service role, `email_run_automations`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { PeopleError, failDb, meets, type PeopleContext } from "../../people/context";
import { createAdminClient } from "../../supabase";
import { adoptedBody, toTemplateRow } from "../templates/service";
import { EMAIL_TEMPLATE_CATALOG, catalogTemplate } from "../templates/catalog";
import {
  DATE_AUTOMATIONS,
  DAYS_AUTOMATIONS,
  SUGGESTED_CATALOG_KEY,
  toAutomationSettings,
  type AutomationPatch,
  type AutomationTemplateOption,
  type AutomationType,
  type EmailAutomationsView,
} from "@/lib/email-automations/model";

type Raw = Record<string, unknown>;

export type TemplateChoice = { templateId: string } | { sourceKey: string } | null;

export type SaveAutomationInput = {
  type: AutomationType;
  enabled?: boolean;
  template?: TemplateChoice;
  sendHourLocal?: number;
  reminderDays?: number;
};

const isAdmin = (ctx: PeopleContext) => ctx.role === "owner" || ctx.role === "admin";

/** Company templates first, then the catalog entries suggested for automations not copied yet. */
export function templateOptions(rows: Raw[]): AutomationTemplateOption[] {
  const live = rows.filter((r) => r.archived_at == null).map(toTemplateRow);
  const usedKeys = new Set(rows.map((r) => r.source_key).filter((k) => typeof k === "string"));
  const suggested = new Set<string>(Object.values(SUGGESTED_CATALOG_KEY));
  const catalog = EMAIL_TEMPLATE_CATALOG.filter(
    (e) => suggested.has(e.key) && !usedKeys.has(e.key),
  ).map((e) => ({ templateId: null, sourceKey: e.key, name: e.name }));
  return [
    ...live.map((t) => ({ templateId: t.id, sourceKey: t.sourceKey, name: t.name })),
    ...catalog,
  ];
}

export function toRpcPatch(
  input: SaveAutomationInput,
  templateId?: string | null,
): AutomationPatch {
  const patch: AutomationPatch = {};
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  if (templateId !== undefined) patch.templateId = templateId;
  if (input.sendHourLocal !== undefined) patch.sendHourLocal = input.sendHourLocal;
  if (input.reminderDays !== undefined) patch.options = { days: input.reminderDays };
  return patch;
}

/** Rejects combinations the database would accept but that make no sense in the screen. */
export function checkInput(input: SaveAutomationInput): void {
  const isDate = (DATE_AUTOMATIONS as readonly string[]).includes(input.type);
  if (input.template !== undefined && !isDate) throw new PeopleError("invalid");
  if (
    input.reminderDays !== undefined &&
    !(DAYS_AUTOMATIONS as readonly string[]).includes(input.type)
  ) {
    throw new PeopleError("invalid");
  }
  if (input.sendHourLocal !== undefined && input.type === "preboarding_submitted_hr") {
    throw new PeopleError("invalid");
  }
}

export async function getEmailAutomations(ctx: PeopleContext): Promise<EmailAutomationsView> {
  const view: EmailAutomationsView = {
    timezone: ctx.timezone,
    automations: null,
    templates: null,
    subscription: null,
  };
  if (isAdmin(ctx)) {
    const [autos, templates] = await Promise.all([
      ctx.db
        .from("email_automations")
        .select("type, enabled, template_id, send_hour_local, options")
        .eq("organization_id", ctx.orgId)
        .returns<Raw[]>(),
      ctx.db
        .from("email_templates")
        .select("id, source_key, name, subject, body, kind, category, archived_at, updated_at")
        .eq("organization_id", ctx.orgId)
        .order("name")
        .limit(500)
        .returns<Raw[]>(),
    ]);
    if (autos.error) failDb(autos.error, "email_automations");
    if (templates.error) failDb(templates.error, "email_templates");
    view.automations = toAutomationSettings(autos.data ?? []);
    view.templates = templateOptions(templates.data ?? []);
  }
  if (meets(ctx.access, ["onboarding"], "view")) {
    const { data, error } = await ctx.db
      .from("email_member_subscriptions")
      .select("type")
      .eq("organization_id", ctx.orgId)
      .eq("user_id", ctx.userId)
      .eq("type", "preboarding_submitted")
      .returns<Raw[]>();
    if (error) failDb(error, "email_member_subscriptions");
    view.subscription = { enabled: (data ?? []).length > 0 };
  }
  return view;
}

/** Id of the company's live copy of a catalog entry, copying it if needed (templates:edit). */
async function adoptCatalog(ctx: PeopleContext, key: string): Promise<string> {
  const entry = catalogTemplate(key);
  if (!entry) throw new PeopleError("not_found");
  const { data: existing, error: readError } = await ctx.db
    .from("email_templates")
    .select("id")
    .eq("organization_id", ctx.orgId)
    .eq("source_key", key)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .returns<Raw[]>();
  if (readError) failDb(readError, "automations.adopt.read");
  const found = existing?.[0];
  if (found && typeof found.id === "string") return found.id;
  const { data, error } = await ctx.db.rpc("copy_email_template", {
    p_org: ctx.orgId,
    p_source_key: key,
    p_fields: { name: entry.name, subject: entry.subject, body: adoptedBody(entry) },
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "automations.adopt.copy");
  if (typeof data !== "string") throw new PeopleError("failed");
  return data;
}

export async function saveEmailAutomation(
  ctx: PeopleContext,
  input: SaveAutomationInput,
): Promise<EmailAutomationsView> {
  // Mirror of the database check; `save_email_automation` verifies owner/admin again.
  if (!isAdmin(ctx)) throw new PeopleError("forbidden");
  checkInput(input);
  let templateId: string | null | undefined;
  if (input.template === null) templateId = null;
  else if (input.template && "templateId" in input.template) {
    templateId = input.template.templateId;
  } else if (input.template) templateId = await adoptCatalog(ctx, input.template.sourceKey);
  const { error } = await ctx.db.rpc("save_email_automation", {
    p_org: ctx.orgId,
    p_type: input.type,
    p_patch: toRpcPatch(input, templateId),
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "save_email_automation");
  return getEmailAutomations(ctx);
}

export async function setEmailSubscription(
  ctx: PeopleContext,
  enabled: boolean,
): Promise<{ enabled: boolean }> {
  const { error } = await ctx.db.rpc("set_email_subscription", {
    p_org: ctx.orgId,
    p_type: "preboarding_submitted",
    p_enabled: enabled,
  });
  if (error) failDb(error, "set_email_subscription");
  return { enabled };
}

/** Cron only (service role). Returns how many mails were enqueued. */
export async function runAutomations(
  now: Date,
  db: SupabaseClient = createAdminClient(),
): Promise<number> {
  const { data, error } = await db.rpc("email_run_automations", { p_now: now.toISOString() });
  if (error) {
    console.error("email.automations: run failed", error.code);
    throw new Error("email_automations_failed");
  }
  return typeof data === "number" ? data : 0;
}
