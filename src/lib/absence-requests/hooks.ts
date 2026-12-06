import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
import {
  cancelApprovedAbsenceRequestFn,
  decideAsApproverFn,
  endMyDelegationFn,
  hrCancelAbsenceRequestFn,
  hrDecideAbsenceRequestFn,
  hrEndDelegationFn,
  hrReassignAbsenceRequestFn,
  hrSetDelegationFn,
  saveAbsenceRequestSettingsFn,
  setMyDelegationFn,
  submitAbsenceRequestFn,
  updateAbsenceRequestFn,
  withdrawAbsenceRequestFn,
} from "@/lib/absence-requests.functions";
import { absenceKeys } from "@/lib/absences/queries";
import { useT } from "@/lib/i18n";
import { peopleErrorCode } from "@/lib/people/types";
import { portalKeys } from "@/lib/portal/queries";
import {
  absenceRequestKeys,
  approvalContextQuery,
  hrContextQuery,
  hrDelegationsQuery,
  hrRequestsQuery,
  hrSettingsQuery,
  myApprovalsQuery,
  myDelegationsQuery,
  myTeamQuery,
  portalOverviewQuery,
} from "./queries";
import type {
  decideInput,
  delegationInput,
  hrFiltersInput,
  RequestBody,
  settingsInput,
} from "./schemas";

/** Toast with the translated people error (409 texts from `people.errors.*`). */
export function useErrorToast() {
  const { t } = useT();
  return (error: unknown) => toast.error(t(`people.errors.${peopleErrorCode(error)}`));
}

export const usePortalOverview = (orgId: string, year: number) =>
  useQuery({ ...portalOverviewQuery(orgId, year), enabled: !!orgId });
export const useMyApprovals = (orgId: string, enabled = true) =>
  useQuery({ ...myApprovalsQuery(orgId), enabled: !!orgId && enabled });
export const useApprovalContext = (orgId: string, id: string | null) =>
  useQuery({ ...approvalContextQuery(orgId, id ?? ""), enabled: !!orgId && !!id });
export const useMyDelegations = (orgId: string, enabled = true) =>
  useQuery({ ...myDelegationsQuery(orgId), enabled: !!orgId && enabled });
export const useMyTeam = (orgId: string, from: string, to: string, enabled = true) =>
  useQuery({ ...myTeamQuery(orgId, from, to), enabled: !!orgId && enabled });

function usePortalInvalidate(orgId: string) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: absenceRequestKeys.portal(orgId) }),
      qc.invalidateQueries({ queryKey: portalKeys.me(orgId) }),
    ]);
}

export function useSubmitRequest(orgId: string) {
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (request: RequestBody) => submitAbsenceRequestFn({ data: { request } }),
    onSuccess: invalidate,
  });
}

export function useUpdateRequest(orgId: string) {
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (input: { id: string; version: number; request: RequestBody }) =>
      updateAbsenceRequestFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useWithdrawRequest(orgId: string) {
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (id: string) => withdrawAbsenceRequestFn({ data: { id } }),
    onSuccess: invalidate,
  });
}

export function useCancelApproved(orgId: string) {
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (id: string) => cancelApprovedAbsenceRequestFn({ data: { id } }),
    onSuccess: invalidate,
  });
}

export function useDecideAsApprover(orgId: string) {
  const qc = useQueryClient();
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (input: z.input<typeof decideInput>) => decideAsApproverFn({ data: input }),
    // Once decided the caller is no longer the approver: the context would answer 403.
    onSuccess: (_out, input) => {
      qc.removeQueries({ queryKey: absenceRequestKeys.context(orgId, input.id) });
      return invalidate();
    },
  });
}

export function useSetMyDelegation(orgId: string) {
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (input: z.input<typeof delegationInput>) => setMyDelegationFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useEndMyDelegation(orgId: string) {
  const invalidate = usePortalInvalidate(orgId);
  return useMutation({
    mutationFn: (id: string) => endMyDelegationFn({ data: { id } }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------------------
// HR
// ---------------------------------------------------------------------------
export const useHrRequests = (
  orgId: string,
  filters: z.input<typeof hrFiltersInput>,
  enabled = true,
) => useQuery({ ...hrRequestsQuery(orgId, filters), enabled: !!orgId && enabled });
export const useHrContext = (orgId: string, id: string | null) =>
  useQuery({ ...hrContextQuery(orgId, id ?? ""), enabled: !!orgId && !!id });
export const useHrSettings = (orgId: string, enabled = true) =>
  useQuery({ ...hrSettingsQuery(orgId), enabled: !!orgId && enabled });
export const useHrDelegations = (orgId: string, enabled = true) =>
  useQuery({ ...hrDelegationsQuery(orgId), enabled: !!orgId && enabled });

function useHrInvalidate(orgId: string) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: absenceRequestKeys.hr(orgId) }),
      // Approving creates an absence: refresh the B13 lists and balances.
      qc.invalidateQueries({ queryKey: absenceKeys.all(orgId) }),
    ]);
}

export function useHrDecide(orgId: string) {
  const invalidate = useHrInvalidate(orgId);
  return useMutation({
    mutationFn: (input: z.input<typeof decideInput>) => hrDecideAbsenceRequestFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useHrReassign(orgId: string) {
  const invalidate = useHrInvalidate(orgId);
  return useMutation({
    mutationFn: (input: { id: string; approverEmployeeId: string | null }) =>
      hrReassignAbsenceRequestFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useHrCancel(orgId: string) {
  const invalidate = useHrInvalidate(orgId);
  return useMutation({
    mutationFn: (id: string) => hrCancelAbsenceRequestFn({ data: { id } }),
    onSuccess: invalidate,
  });
}

export function useSaveRequestSettings(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: z.input<typeof settingsInput>) =>
      saveAbsenceRequestSettingsFn({ data: patch }),
    onSuccess: (data) => qc.setQueryData(absenceRequestKeys.hrSettings(orgId), data),
  });
}

export function useHrSetDelegation(orgId: string) {
  const invalidate = useHrInvalidate(orgId);
  return useMutation({
    mutationFn: (input: z.input<typeof delegationInput>) => hrSetDelegationFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useHrEndDelegation(orgId: string) {
  const invalidate = useHrInvalidate(orgId);
  return useMutation({
    mutationFn: (id: string) => hrEndDelegationFn({ data: { id } }),
    onSuccess: invalidate,
  });
}
