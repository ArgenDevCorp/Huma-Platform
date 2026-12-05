/**
 * Org chart query key and options. Under the people root on purpose: people writes (manager
 * changes, hires, exits) invalidate `["people", orgId]`, and the key is dropped with the people
 * cache when the signed-in user changes.
 */
import { queryOptions } from "@tanstack/react-query";
import { getOrgChartFn } from "@/lib/org-chart.functions";

export const orgChartKeys = {
  chart: (orgId: string) => ["people", orgId, "org-chart"] as const,
};

export const orgChartQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: orgChartKeys.chart(orgId), queryFn: () => getOrgChartFn() });
