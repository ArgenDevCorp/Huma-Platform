/** Timeline hooks. Must be used under the `/dashboard` route. */
import { useQuery } from "@tanstack/react-query";
import { useActiveOrg } from "@/lib/people/hooks";
import { snapshotQueryOptions, timelineQueryOptions } from "./queries";

export function useEmployeeTimeline(employeeId: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...timelineQueryOptions(orgId, employeeId), enabled: enabled && !!orgId });
}

export function useEmployeeSnapshot(employeeId: string, on: string | null) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...snapshotQueryOptions(orgId, employeeId, on ?? ""),
    enabled: !!orgId && !!on,
  });
}
