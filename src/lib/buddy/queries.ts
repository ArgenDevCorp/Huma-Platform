/**
 * Buddy query keys and queryOptions. Under the people root on purpose: dropped with the people
 * cache when the signed-in user changes (visibility depends on the member's permissions).
 */
import { queryOptions } from "@tanstack/react-query";
import { getBuddyKitFn, getBuddyOverviewFn, getBuddySuggestionsFn } from "@/lib/buddy.functions";

export const buddyKeys = {
  all: (orgId: string) => ["people", orgId, "buddy"] as const,
  overview: (orgId: string) => ["people", orgId, "buddy", "overview"] as const,
  kit: (orgId: string) => ["people", orgId, "buddy", "kit"] as const,
  suggestions: (orgId: string, employeeId: string) =>
    ["people", orgId, "buddy", "suggestions", employeeId] as const,
};

export const buddyOverviewQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: buddyKeys.overview(orgId), queryFn: () => getBuddyOverviewFn() });

export const buddyKitQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: buddyKeys.kit(orgId), queryFn: () => getBuddyKitFn() });

export const buddySuggestionsQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: buddyKeys.suggestions(orgId, employeeId),
    queryFn: () => getBuddySuggestionsFn({ data: { employeeId } }),
  });
