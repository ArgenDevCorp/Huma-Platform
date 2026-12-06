/** Job history hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addJobHistoryEntryFn, voidJobHistoryEntryFn } from "@/lib/job-history.functions";
import { useActiveOrg } from "@/lib/people/hooks";
import { jobHistoryQueryOptions } from "./queries";
import type { JobEntryInput } from "./schemas";

export function useJobHistory(employeeId: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...jobHistoryQueryOptions(orgId, employeeId), enabled: enabled && !!orgId });
}

export function useJobHistoryMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["people", orgId] });
  const add = useMutation({
    mutationFn: (input: { employeeId: string; entry: JobEntryInput }) =>
      addJobHistoryEntryFn({ data: input }),
    onSuccess: invalidate,
  });
  const voidEntry = useMutation({
    mutationFn: (input: { entryId: string; reason: string }) =>
      voidJobHistoryEntryFn({ data: input }),
    onSuccess: invalidate,
  });
  return { add, voidEntry };
}
