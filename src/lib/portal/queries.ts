/** Employee portal query keys (B14). Under a "portal" root, scoped by organization. */
import { queryOptions } from "@tanstack/react-query";
import { getMyOnboardingTasksFn, getPortalAccountsFn, getPortalMeFn } from "@/lib/portal.functions";

export const portalKeys = {
  all: ["portal"] as const,
  accounts: () => ["portal", "accounts"] as const,
  me: (orgId: string) => ["portal", orgId, "me"] as const,
  tasks: (orgId: string) => ["portal", orgId, "onboarding-tasks"] as const,
  links: (orgId: string) => ["portal", orgId, "links"] as const,
  /** Ajustes > Portal editor (owner/admin), separate from the portal read. */
  companyLinks: (orgId: string) => ["company-links", orgId] as const,
};

export const portalAccountsQueryOptions = () =>
  queryOptions({ queryKey: portalKeys.accounts(), queryFn: () => getPortalAccountsFn() });

export const portalMeQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: portalKeys.me(orgId), queryFn: () => getPortalMeFn() });

export const portalTasksQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: portalKeys.tasks(orgId),
    queryFn: () => getMyOnboardingTasksFn(),
    enabled: !!orgId,
  });
