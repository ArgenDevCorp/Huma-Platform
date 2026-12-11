import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { completeMyOnboardingTaskFn, switchPortalOrganizationFn } from "@/lib/portal.functions";
import {
  portalAccountsQueryOptions,
  portalKeys,
  portalMeQueryOptions,
  portalTasksQueryOptions,
} from "./queries";
import {
  getCompanyLinksFn,
  getPortalLinksFn,
  saveCompanyLinksFn,
} from "@/lib/portal-links.functions";
import type { CompanyLink } from "./links";

export function usePortalAccounts() {
  return useQuery(portalAccountsQueryOptions());
}

export function usePortalMe(orgId: string) {
  return useQuery(portalMeQueryOptions(orgId));
}

export function useSwitchPortalOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (organizationId: string) =>
      switchPortalOrganizationFn({ data: { organizationId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

/** "Mis pendientes": my onboarding steps. */
export function usePortalTasks(orgId: string) {
  return useQuery(portalTasksQueryOptions(orgId));
}

export function useCompletePortalTask(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { employeeId: string; stepId: number }) =>
      completeMyOnboardingTaskFn({ data: input }),
    onSettled: () => qc.invalidateQueries({ queryKey: portalKeys.tasks(orgId) }),
  });
}

/** "Enlaces de la empresa" on the portal home. */
export function usePortalCompanyLinks(orgId: string) {
  return useQuery({
    queryKey: portalKeys.links(orgId),
    queryFn: () => getPortalLinksFn(),
    enabled: !!orgId,
  });
}

/** Ajustes > Portal: the company's link list (owner/admin). */
export function useCompanyLinks(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: portalKeys.companyLinks(orgId),
    queryFn: () => getCompanyLinksFn(),
    enabled: enabled && !!orgId,
  });
}

export function useSaveCompanyLinks(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (links: CompanyLink[]) => saveCompanyLinksFn({ data: { links } }),
    onSuccess: (links) => {
      qc.setQueryData(portalKeys.companyLinks(orgId), links);
      void qc.invalidateQueries({ queryKey: portalKeys.links(orgId) });
    },
  });
}
