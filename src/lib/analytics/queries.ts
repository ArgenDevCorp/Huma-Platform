/** People analytics query keys (scoped by organization) and queryOptions factories. */
import { queryOptions } from "@tanstack/react-query";
import { getAnalyticsPeopleFn } from "@/lib/analytics.functions";
import type { AnalyticsPeopleInput } from "./schemas";

export const analyticsKeys = {
  all: (orgId: string) => ["analytics", orgId] as const,
  people: (orgId: string, input: AnalyticsPeopleInput) =>
    ["analytics", orgId, "people", input.from, input.to, input.area ?? "all"] as const,
};

export const analyticsPeopleQueryOptions = (orgId: string, input: AnalyticsPeopleInput) =>
  queryOptions({
    queryKey: analyticsKeys.people(orgId, input),
    queryFn: () => getAnalyticsPeopleFn({ data: input }),
  });
