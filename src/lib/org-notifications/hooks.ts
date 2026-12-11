/**
 * Org notifications stored in the database (design 4.1, 4.4). Never suspends the shell: an
 * empty list while loading or on error.
 */
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { runFileAction } from "@/lib/files/hooks";
import { orgNotificationsKeys, orgNotificationsQueryOptions } from "@/lib/files/queries";
import type { OrgNotificationRow } from "@/lib/files/types";
import {
  listOrgNotificationsPageFn,
  markOrgNotificationsFn,
} from "@/lib/org-notifications.functions";
import { NOTIFICATIONS_PAGE_SIZE } from "@/lib/notifications/page";
import { useActiveOrg } from "@/lib/people/hooks";

const EMPTY: OrgNotificationRow[] = [];

export function useOrgNotifications(): OrgNotificationRow[] {
  const { orgId } = useActiveOrg();
  const q = useQuery({ ...orgNotificationsQueryOptions(orgId), enabled: Boolean(orgId) });
  return q.data?.items ?? EMPTY;
}

/**
 * OPS-10: every notification, a page at a time ("Notificaciones" page). Its key starts with the
 * bell's, so the bell's actions (read, dismiss) refresh it too.
 */
export function useOrgNotificationPages() {
  const { orgId } = useActiveOrg();
  return useInfiniteQuery({
    queryKey: [...orgNotificationsKeys.list(orgId), "pages"],
    queryFn: ({ pageParam }) =>
      listOrgNotificationsPageFn({ data: { cursor: pageParam, limit: NOTIFICATIONS_PAGE_SIZE } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(orgId),
  });
}

export function useOrgNotificationActions() {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();

  return useMemo(() => {
    const key = orgNotificationsKeys.list(orgId);
    /** Optimistic local update, then the server call; refetch afterwards either way. */
    const apply = async (
      update: (items: OrgNotificationRow[]) => OrgNotificationRow[],
      call: () => Promise<unknown>,
    ) => {
      queryClient.setQueryData(key, (old: { items: OrgNotificationRow[] } | undefined) =>
        old ? { items: update(old.items) } : old,
      );
      try {
        await runFileAction(call);
      } finally {
        await queryClient.invalidateQueries({ queryKey: key });
      }
    };

    return {
      markRead: (id: string) =>
        apply(
          (items) => items.map((n) => (n.id === id ? { ...n, read: true } : n)),
          () => markOrgNotificationsFn({ data: { ids: [id], action: "read" } }),
        ),
      markAllRead: () =>
        apply(
          (items) => items.map((n) => ({ ...n, read: true })),
          () => markOrgNotificationsFn({ data: { action: "read" } }),
        ),
      dismissAll: () =>
        apply(
          () => [],
          () => markOrgNotificationsFn({ data: { action: "dismiss" } }),
        ),
    };
  }, [orgId, queryClient]);
}
