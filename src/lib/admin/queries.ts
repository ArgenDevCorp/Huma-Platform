/** Admin query keys (scoped by organization) and queryOptions factories (B9). */
import { queryOptions } from "@tanstack/react-query";
import { getOrganizationSettingsFn, listCatalogFn, listOrgMembersFn } from "@/lib/admin.functions";

export const adminKeys = {
  all: (orgId: string) => ["admin", orgId] as const,
  members: (orgId: string) => ["admin", orgId, "members"] as const,
  orgSettings: (orgId: string) => ["admin", orgId, "org-settings"] as const,
  catalog: (orgId: string) => ["admin", orgId, "catalog"] as const,
};

export const orgMembersQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: adminKeys.members(orgId), queryFn: () => listOrgMembersFn() });

export const organizationSettingsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: adminKeys.orgSettings(orgId),
    queryFn: () => getOrganizationSettingsFn(),
  });

export const adminCatalogQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: adminKeys.catalog(orgId), queryFn: () => listCatalogFn() });
