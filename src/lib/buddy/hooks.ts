/** Onboarding buddy hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveOrg } from "@/lib/people/hooks";
import {
  assignBuddyFn,
  endBuddyFn,
  removeBuddyKitFileFn,
  saveBuddyKitFn,
  uploadBuddyKitFileFn,
} from "@/lib/buddy.functions";
import { toFormData } from "@/lib/files/to-form-data";
import {
  buddyKeys,
  buddyKitQueryOptions,
  buddyOverviewQueryOptions,
  buddySuggestionsQueryOptions,
} from "./queries";
import type { SaveKitInput } from "./schemas";

export function useBuddyOverview(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...buddyOverviewQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useBuddyKit(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...buddyKitQueryOptions(orgId), enabled: enabled && !!orgId });
}

/** B20: suggested buddies of one new hire (only for onboarding:edit). */
export function useBuddySuggestions(employeeId: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...buddySuggestionsQueryOptions(orgId, employeeId),
    enabled: enabled && !!orgId && !!employeeId,
  });
}

export function useBuddyMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  // The whole buddy root: overview and the suggestions (loads change after an assignment).
  const invalidate = () => qc.invalidateQueries({ queryKey: buddyKeys.all(orgId) });
  const assign = useMutation({
    mutationFn: (input: { employeeId: string; buddyEmployeeId: string }) =>
      assignBuddyFn({ data: input }),
    onSuccess: invalidate,
  });
  const end = useMutation({
    mutationFn: (employeeId: string) => endBuddyFn({ data: { employeeId } }),
    onSuccess: invalidate,
  });
  return { assign, end };
}

export function useBuddyKitMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: buddyKeys.kit(orgId) });
  const save = useMutation({
    mutationFn: (input: SaveKitInput) => saveBuddyKitFn({ data: input }),
    onSuccess: invalidate,
  });
  const upload = useMutation({
    mutationFn: (file: File) => uploadBuddyKitFileFn({ data: toFormData({}, file) }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (fileId: string) => removeBuddyKitFileFn({ data: { fileId } }),
    onSuccess: invalidate,
  });
  return { save, upload, remove };
}
