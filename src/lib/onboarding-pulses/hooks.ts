/** Onboarding pulse hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveOrg } from "@/lib/people/hooks";
import {
  getPulseResponsesFn,
  revokePulseFn,
  savePulseSettingsFn,
} from "@/lib/onboarding-pulses.functions";
import { pulseKeys, pulseSettingsQueryOptions, pulseStatusQueryOptions } from "./queries";
import type { PulseSettingsPatch } from "./schemas";

export function usePulseSettings(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...pulseSettingsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function usePulseStatus(employeeId?: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...pulseStatusQueryOptions(orgId, employeeId), enabled: enabled && !!orgId });
}

/** Audited read: only enabled while the detail panel is open (onboarding:edit). */
export function usePulseResponses(employeeId: string | null, enabled: boolean) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: pulseKeys.responses(orgId, employeeId ?? ""),
    queryFn: () => getPulseResponsesFn({ data: { employeeId: employeeId ?? "" } }),
    enabled: enabled && !!orgId && !!employeeId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    // Each fetch writes `onboarding_pulse.responses_viewed`: only when the panel opens.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function usePulseMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  // Never the responses: refetching them would write another `responses_viewed` audit row.
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({
        queryKey: pulseKeys.all(orgId),
        predicate: (q) => q.queryKey[3] !== "responses",
      }),
      qc.invalidateQueries({ queryKey: ["people", orgId, "onboarding-health"] }),
    ]);
  const save = useMutation({
    mutationFn: (patch: PulseSettingsPatch) => savePulseSettingsFn({ data: patch }),
    onSuccess: invalidate,
  });
  const revoke = useMutation({
    mutationFn: (invitationId: string) => revokePulseFn({ data: { invitationId } }),
    onSuccess: invalidate,
  });
  return { save, revoke };
}
