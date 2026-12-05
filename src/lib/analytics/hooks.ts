import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useActiveOrg } from "@/lib/people/hooks";
import { analyticsPeopleQueryOptions } from "./queries";
import type { AnalyticsPeopleInput } from "./schemas";

/** Raw people figures for the period and area, computed on the server. */
export function useAnalyticsPeople(input: AnalyticsPeopleInput, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...analyticsPeopleQueryOptions(orgId, input),
    enabled: enabled && !!orgId,
    placeholderData: keepPreviousData,
  });
}
