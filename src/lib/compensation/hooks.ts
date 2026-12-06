/** Compensation hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { recordCompensationFn, voidCompensationFn } from "@/lib/compensation.functions";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { canViewCompensation } from "@/lib/timeline/permissions";
import { compensationsQueryOptions } from "./queries";
import type { CompensationEntryInput } from "./schemas";

/** UI gating only (the server checks payroll:edit again). */
export function useCanViewCompensation() {
  return canViewCompensation(useModuleAccess());
}

export function useCompensations(employeeId: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...compensationsQueryOptions(orgId, employeeId),
    enabled: enabled && !!orgId,
  });
}

export function useCompensationMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["people", orgId] });
  const record = useMutation({
    mutationFn: (input: { employeeId: string; entry: CompensationEntryInput }) =>
      recordCompensationFn({ data: input }),
    onSuccess: invalidate,
  });
  const voidEntry = useMutation({
    mutationFn: (input: { id: string; reason: string }) => voidCompensationFn({ data: input }),
    onSuccess: invalidate,
  });
  return { record, voidEntry };
}
