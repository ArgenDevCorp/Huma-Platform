/**
 * Leader alerts in the mail worker (B13 part C). The outbox rows are kind `automation` with
 * template key `leader_<milestone>`; `run_leader_alerts` enqueues them. The collaborator's
 * variables come from `leader_alert_render_vars` (merged by the queue), and when the company
 * did not pick a template the suggested message of the catalog (es/en) is used.
 *
 * Every value still goes through `fillTemplate` + the escaping of `render.ts`.
 */
import enLeader from "@/locales/en/leaderAlerts";
import esLeader from "@/locales/es/leaderAlerts";
import { LEADER_MILESTONES, type LeaderMilestone } from "@/lib/leader-alerts/model";
import type { RenderContext } from "./context";

const CATALOGS = { es: esLeader, en: enLeader } as const;

const KEY_RE = /^leader_([a-z_]+)$/;

function milestoneOf(templateKey: string | null | undefined): LeaderMilestone | null {
  const m = KEY_RE.exec(templateKey ?? "");
  const value = m?.[1];
  return value && (LEADER_MILESTONES as readonly string[]).includes(value)
    ? (value as LeaderMilestone)
    : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Raw `email_render_context` result of a leader alert. */
export function isLeaderAlertContext(ctx: unknown): ctx is Record<string, unknown> {
  return (
    isRecord(ctx) &&
    ctx.kind === "automation" &&
    typeof ctx.templateKey === "string" &&
    milestoneOf(ctx.templateKey) !== null
  );
}

/** Adds the collaborator's variables (strings only) to the raw context. */
export function mergeLeaderAlertVars(
  ctx: Record<string, unknown>,
  extra: unknown,
): Record<string, unknown> {
  const vars = isRecord(extra) && isRecord(extra.variables) ? extra.variables : {};
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) {
    if (typeof v === "string" && /^[a-z_]+$/.test(k)) clean[k] = v;
  }
  return {
    ...ctx,
    variables: { ...(isRecord(ctx.variables) ? ctx.variables : {}), ...clean },
  };
}

function formatDay(iso: string, lang: "es" | "en"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(date);
}

export type LeaderAlertParts = {
  template: { subject: string; body: string } | null;
  variables: Record<string, string>;
};

/** Suggested template and display variables of a leader alert; null for any other mail. */
export function leaderAlertParts(ctx: RenderContext, lang: "es" | "en"): LeaderAlertParts | null {
  if (ctx.kind !== "automation") return null;
  const milestone = milestoneOf(ctx.templateKey);
  if (!milestone) return null;
  const c = CATALOGS[lang];
  const raw = ctx.variables.hito_fecha;
  return {
    template: ctx.template ? null : c.mail[milestone],
    variables: {
      hito: c.milestones[milestone],
      fecha_hito: typeof raw === "string" ? formatDay(raw, lang) : "",
    },
  };
}
