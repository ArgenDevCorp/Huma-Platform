import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { completeMyOnboardingTaskFn, switchPortalOrganizationFn } from "@/lib/portal.functions";
import {
  portalAccountsQueryOptions,
  portalKeys,
  portalMeQueryOptions,
  portalTasksQueryOptions,
} from "./queries";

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
