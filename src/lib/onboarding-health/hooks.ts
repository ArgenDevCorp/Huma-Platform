/** Onboarding health hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveOrg } from "@/lib/people/hooks";
import { setDigestSubscriptionFn } from "@/lib/onboarding-health.functions";
import {
  digestStatusQueryOptions,
  healthKeys,
  onboardingHealthQueryOptions,
  pulseParticipationQueryOptions,
} from "./queries";

export function useOnboardingHealth(departmentId: string | null = null, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...onboardingHealthQueryOptions(orgId, departmentId),
    enabled: enabled && !!orgId,
  });
}

export function useDigestStatus(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...digestStatusQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function usePulseParticipation(from: string, to: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...pulseParticipationQueryOptions(orgId, from, to),
    enabled: enabled && !!orgId,
  });
}

export function useDigestMutation() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => setDigestSubscriptionFn({ data: { enabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: healthKeys.digest(orgId) }),
  });
}
