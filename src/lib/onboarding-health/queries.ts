/** Onboarding health query keys (under the people root: dropped when the user changes). */
import { queryOptions } from "@tanstack/react-query";
import {
  getDigestSubscriptionFn,
  getOnboardingHealthFn,
  getPulseParticipationFn,
} from "@/lib/onboarding-health.functions";

export const healthKeys = {
  all: (orgId: string) => ["people", orgId, "onboarding-health"] as const,
  panel: (orgId: string, departmentId: string | null) =>
    ["people", orgId, "onboarding-health", "panel", departmentId ?? "all"] as const,
  digest: (orgId: string) => ["people", orgId, "onboarding-health", "digest"] as const,
  participation: (orgId: string, from: string, to: string) =>
    ["people", orgId, "onboarding-health", "participation", from, to] as const,
};

export const onboardingHealthQueryOptions = (orgId: string, departmentId: string | null = null) =>
  queryOptions({
    queryKey: healthKeys.panel(orgId, departmentId),
    queryFn: () => getOnboardingHealthFn({ data: departmentId ? { departmentId } : {} }),
  });

export const digestStatusQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: healthKeys.digest(orgId), queryFn: () => getDigestSubscriptionFn() });

export const pulseParticipationQueryOptions = (orgId: string, from: string, to: string) =>
  queryOptions({
    queryKey: healthKeys.participation(orgId, from, to),
    queryFn: () => getPulseParticipationFn({ data: { from, to } }),
  });
