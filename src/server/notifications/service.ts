/**
 * In-app notifications persisted for the organization (design 1.4, 3.2, 4.4). Visibility is
 * RLS (`can_access(org, module, 'view')`); read/dismissed state is per user.
 */
import { ORG_NOTIFICATION_COLUMNS, toOrgNotificationRow } from "@/lib/files/mapping";
import type { OrgNotificationRow } from "@/lib/files/types";
import { failFileDb } from "../files/errors";
import type { PeopleContext } from "../people/context";

type Raw = Record<string, unknown>;

const LIST_LIMIT = 30;
/** Read a margin beyond the limit so dismissed rows do not empty the list. */
const SCAN_LIMIT = 200;

export async function listOrgNotifications(
  ctx: PeopleContext,
): Promise<{ items: OrgNotificationRow[] }> {
  const { data, error } = await ctx.db
    .from("org_notifications")
    .select(ORG_NOTIFICATION_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(SCAN_LIMIT)
    .returns<Raw[]>();
  if (error) failFileDb(error, "org_notifications");
  const rows = data ?? [];
  if (rows.length === 0) return { items: [] };

  const { data: states, error: stateError } = await ctx.db
    .from("org_notification_states")
    .select("notification_id, read_at, dismissed_at")
    .eq("user_id", ctx.userId)
    .in(
      "notification_id",
      rows.map((r) => String(r.id)),
    )
    .returns<Raw[]>();
  if (stateError) failFileDb(stateError, "org_notification_states");
  const byId = new Map((states ?? []).map((s) => [String(s.notification_id), s]));

  const items: OrgNotificationRow[] = [];
  for (const r of rows) {
    const state = byId.get(String(r.id));
    if (state?.dismissed_at != null) continue;
    const item = toOrgNotificationRow(r, state);
    if (item) items.push(item);
    if (items.length >= LIST_LIMIT) break;
  }
  return { items };
}

export async function markOrgNotifications(
  ctx: PeopleContext,
  input: { ids?: string[]; action: "read" | "dismiss" },
): Promise<{ ok: true }> {
  const { error } = await ctx.db.rpc("mark_org_notifications", {
    p_org: ctx.orgId,
    p_ids: input.ids ?? null,
    p_action: input.action,
  });
  if (error) failFileDb(error, "mark_org_notifications");
  return { ok: true };
}
