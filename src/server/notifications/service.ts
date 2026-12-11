/**
 * In-app notifications persisted for the organization (design 1.4, 3.2, 4.4). Visibility is
 * RLS (`can_access(org, module, 'view')`); read/dismissed state is per user.
 */
import { ORG_NOTIFICATION_COLUMNS, toOrgNotificationRow } from "@/lib/files/mapping";
import type { OrgNotificationRow } from "@/lib/files/types";
import {
  closeNotificationPage,
  decodeNotificationCursor,
  encodeNotificationCursor,
  fillNotificationPage,
  notificationsAfterFilter,
} from "@/lib/notifications/page";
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

/**
 * OPS-10: one page of the "Notificaciones" page, newest first, without the ones this user
 * dismissed. Keyset on (created_at, id), so rows created in the same instant are not skipped.
 * Same visibility as the bell (RLS by module).
 */
export async function listOrgNotificationsPage(
  ctx: PeopleContext,
  input: { cursor?: string | null; limit: number },
): Promise<{ items: OrgNotificationRow[]; nextCursor: string | null }> {
  let after = decodeNotificationCursor(input.cursor);
  if (input.cursor && !after) return { items: [], nextCursor: null };
  const page: OrgNotificationRow[] = [];
  // Bounded: a user who dismissed thousands of rows gets a short page and a cursor, not a hang.
  for (let scans = 0; scans < 5; scans++) {
    let query = ctx.db
      .from("org_notifications")
      .select(ORG_NOTIFICATION_COLUMNS)
      .eq("organization_id", ctx.orgId);
    if (after) query = query.or(notificationsAfterFilter(after));
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id")
      .limit(SCAN_LIMIT)
      .returns<Raw[]>();
    if (error) failFileDb(error, "org_notifications");
    const rows = data ?? [];
    if (rows.length === 0) break;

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
    const dismissed = new Set<string>();
    const batch: OrgNotificationRow[] = [];
    for (const r of rows) {
      const state = byId.get(String(r.id));
      if (state?.dismissed_at != null) dismissed.add(String(r.id));
      const item = toOrgNotificationRow(r, state);
      if (item) batch.push(item);
    }
    if (fillNotificationPage(page, batch, dismissed, input.limit).done) break;
    if (rows.length < SCAN_LIMIT) break;
    const last = rows[rows.length - 1];
    after = { createdAt: String(last.created_at), id: String(last.id) };
    if (scans === 4) {
      // Scan budget spent: hand back what there is and continue from the last scanned row.
      return { items: page, nextCursor: encodeNotificationCursor(after) };
    }
  }
  return closeNotificationPage(page, input.limit);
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
