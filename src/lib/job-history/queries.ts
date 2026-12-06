/** Under the people root: dropped when the user changes and refreshed by people writes. */
import { queryOptions } from "@tanstack/react-query";
import { listJobHistoryFn } from "@/lib/job-history.functions";

export const jobHistoryKeys = {
  employee: (orgId: string, employeeId: string) =>
    ["people", orgId, "job-history", employeeId] as const,
};

export const jobHistoryQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: jobHistoryKeys.employee(orgId, employeeId),
    queryFn: () => listJobHistoryFn({ data: { employeeId } }),
  });
