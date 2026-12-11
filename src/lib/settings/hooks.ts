/** Settings hub hooks. Must be used under the `/dashboard` route. */
import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useMemo } from "react";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { recruitingSettingsQueryOptions } from "@/lib/recruiting/settings-queries";
import { settingsGroups, type SettingsGroup, type SettingsGroupId } from "./groups";

/**
 * Groups the caller sees and edits. The Selección settings are only fetched for owners and
 * admins and only when `withRecruiting` (the hub and the Selección button need them; other
 * module buttons do not).
 */
export function useSettingsGroups({ withRecruiting = true }: { withRecruiting?: boolean } = {}) {
  const { session } = useRouteContext({ from: "/dashboard" });
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const role = session.memberships.find((m) => m.organizationId === orgId)?.role;
  const isOrgAdmin = role === "owner" || role === "admin";
  const recruitingQuery = useQuery({
    ...recruitingSettingsQueryOptions(orgId, session.user.id),
    enabled: withRecruiting && isOrgAdmin && !!orgId,
  });
  const data = recruitingQuery.data;
  const recruiting = data ? { enabled: data.enabled, hasData: data.hasData } : null;
  const groups = useMemo(
    () => settingsGroups({ role, access, recruiting }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, access, recruiting?.enabled, recruiting?.hasData],
  );
  const byId = useMemo(
    () =>
      Object.fromEntries(groups.map((g) => [g.id, g])) as Record<SettingsGroupId, SettingsGroup>,
    [groups],
  );
  return { groups, byId, sections: groups[0].sections, role, isOrgAdmin, recruitingQuery };
}
