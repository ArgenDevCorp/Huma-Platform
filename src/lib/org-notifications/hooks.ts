/**
 * Org notifications stored in the database (design 4.1, 4.4). Never suspends the shell: an
 * empty list while loading or on error.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { runFileAction } from "@/lib/files/hooks";
import { orgNotificationsKeys, orgNotificationsQueryOptions } from "@/lib/files/queries";
import type { OrgNotificationRow } from "@/lib/files/types";
import { markOrgNotificationsFn } from "@/lib/org-notifications.functions";
import { useActiveOrg } from "@/lib/people/hooks";

const EMPTY: OrgNotificationRow[] = [];

export function useOrgNotifications(): OrgNotificationRow[] {
  const { orgId } = useActiveOrg();
  const q = useQuery({ ...orgNotificationsQueryOptions(orgId), enabled: Boolean(orgId) });
  return q.data?.items ?? EMPTY;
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
