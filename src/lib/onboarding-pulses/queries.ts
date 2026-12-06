/**
 * Onboarding pulse query keys. Under the people root on purpose: dropped with the people cache
 * when the signed-in user changes (visibility depends on the member's permissions). Responses
 * are never cached in a list: they are fetched (and audited) when the detail panel opens.
 */
import { queryOptions } from "@tanstack/react-query";
import { getPulseSettingsFn, getPulseStatusFn } from "@/lib/onboarding-pulses.functions";

export const pulseKeys = {
  all: (orgId: string) => ["people", orgId, "pulses"] as const,
  settings: (orgId: string) => ["people", orgId, "pulses", "settings"] as const,
  status: (orgId: string, employeeId?: string) =>
    ["people", orgId, "pulses", "status", employeeId ?? "all"] as const,
  responses: (orgId: string, employeeId: string) =>
    ["people", orgId, "pulses", "responses", employeeId] as const,
};

export const pulseSettingsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: pulseKeys.settings(orgId), queryFn: () => getPulseSettingsFn() });

export const pulseStatusQueryOptions = (orgId: string, employeeId?: string) =>
  queryOptions({
    queryKey: pulseKeys.status(orgId, employeeId),
    queryFn: () => getPulseStatusFn({ data: employeeId ? { employeeId } : {} }),
  });
