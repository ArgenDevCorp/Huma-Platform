/**
 * OPS-10: keyset pages of the org notifications ("Notificaciones" page). Rows come newest first
 * (`created_at desc, id asc`); dismissed ones are skipped per user, so a page is filled from as
 * many scanned rows as needed. Pure: the server service does the queries.
 */

export const NOTIFICATIONS_PAGE_SIZE = 20;
export const NOTIFICATIONS_PAGE_MAX = 50;

/** Position after which the next page starts: the last row of the current page. */
export type NotificationCursor = { createdAt: string; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Postgres timestamptz as PostgREST returns it (microseconds and offset kept). */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export function encodeNotificationCursor(c: NotificationCursor): string {
  return `${c.createdAt}|${c.id}`;
}

/** Null for anything that is not a cursor this module produced (never reaches a query). */
export function decodeNotificationCursor(
  raw: string | null | undefined,
): NotificationCursor | null {
  if (!raw) return null;
  const sep = raw.lastIndexOf("|");
  if (sep < 0) return null;
  const createdAt = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  return TIMESTAMP.test(createdAt) && UUID.test(id) ? { createdAt, id } : null;
}

/**
 * PostgREST `or` filter for "after the cursor" in `created_at desc, id asc` order. Values are
 * double-quoted: a timestamp carries `:`, `.` and `+`.
 */
export function notificationsAfterFilter(c: NotificationCursor): string {
  return `created_at.lt."${c.createdAt}",and(created_at.eq."${c.createdAt}",id.gt.${c.id})`;
}

/**
 * Adds the visible rows of one scanned batch to the page. Asks for one item more than the page
 * size, so a full page knows whether another one follows without an empty last page.
 */
export function fillNotificationPage<T extends { id: string; createdAt: string }>(
  page: T[],
  batch: T[],
  dismissed: ReadonlySet<string>,
  limit: number,
): { done: boolean } {
  for (const item of batch) {
    if (dismissed.has(item.id)) continue;
    page.push(item);
    if (page.length > limit) return { done: true };
  }
  return { done: false };
}

/** The page to return: at most `limit` items, and the cursor of the next one when there is more. */
export function closeNotificationPage<T extends { id: string; createdAt: string }>(
  page: T[],
  limit: number,
): { items: T[]; nextCursor: string | null } {
  if (page.length <= limit) return { items: page, nextCursor: null };
  const items = page.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: encodeNotificationCursor({ createdAt: last.createdAt, id: last.id }),
  };
}

export type UnreadSummary =
  | { kind: "none" }
  | { kind: "exact"; count: number }
  | { kind: "atLeast"; count: number }
  | { kind: "unknown" };

/**
 * What the page header can say about unread notifications. With more pages still unloaded the
 * loaded count is only a lower bound, and "Marcar todas" (which marks every notification on the
 * server) must stay enabled even if every loaded one is read.
 */
export function unreadSummary(loadedUnread: number, hasMore: boolean): UnreadSummary {
  if (!hasMore) return loadedUnread > 0 ? { kind: "exact", count: loadedUnread } : { kind: "none" };
  return loadedUnread > 0 ? { kind: "atLeast", count: loadedUnread } : { kind: "unknown" };
}
