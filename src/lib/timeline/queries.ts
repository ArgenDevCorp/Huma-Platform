/** Under the people root: dropped on user change, refreshed by any people write. */
import { queryOptions } from "@tanstack/react-query";
import { getEmployeeSnapshotFn, getEmployeeTimelineFn } from "@/lib/timeline.functions";

export const timelineKeys = {
  employee: (orgId: string, employeeId: string) =>
    ["people", orgId, "timeline", employeeId] as const,
  snapshot: (orgId: string, employeeId: string, on: string) =>
    ["people", orgId, "timeline", employeeId, "snapshot", on] as const,
};

export const timelineQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: timelineKeys.employee(orgId, employeeId),
    queryFn: () => getEmployeeTimelineFn({ data: { employeeId } }),
  });

export const snapshotQueryOptions = (orgId: string, employeeId: string, on: string) =>
  queryOptions({
    queryKey: timelineKeys.snapshot(orgId, employeeId, on),
    queryFn: () => getEmployeeSnapshotFn({ data: { employeeId, on } }),
  });
