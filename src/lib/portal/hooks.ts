import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { switchPortalOrganizationFn } from "@/lib/portal.functions";
import { portalAccountsQueryOptions, portalKeys, portalMeQueryOptions } from "./queries";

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
