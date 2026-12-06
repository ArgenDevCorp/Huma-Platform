/** Under the people root: dropped when the signed-in user changes (no salaries left in cache). */
import { queryOptions } from "@tanstack/react-query";
import { listCompensationsFn } from "@/lib/compensation.functions";

export const compensationKeys = {
  employee: (orgId: string, employeeId: string) =>
    ["people", orgId, "compensation", employeeId] as const,
};

export const compensationsQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: compensationKeys.employee(orgId, employeeId),
    queryFn: () => listCompensationsFn({ data: { employeeId } }),
  });
