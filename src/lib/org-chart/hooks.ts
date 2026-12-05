/** Org chart hooks. Must be used under the `/dashboard` route. */
import { useQuery } from "@tanstack/react-query";
import { useActiveOrg } from "@/lib/people/hooks";
import { orgChartQueryOptions } from "./queries";

export function useOrgChart(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...orgChartQueryOptions(orgId), enabled: enabled && !!orgId });
}
