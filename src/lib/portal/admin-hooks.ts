/**
 * HR/admin hooks of the employee portal (B14). Keys under the people root: dropped with the
 * people cache when the signed-in user changes.
 */
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPortalInvitationsFn,
  getBulkInviteCandidatesFn,
  getPortalInviteAddressesFn,
  linkMemberEmployeeFn,
  listMemberEmployeeLinksFn,
  listPortalAccessFn,
  resendPortalInvitationFn,
  revokeEmployeeAccountFn,
  revokePortalInvitationFn,
  unlinkMemberEmployeeFn,
} from "@/lib/portal-admin.functions";

export const portalAdminKeys = {
  all: (orgId: string) => ["people", orgId, "portal-admin"] as const,
  access: (orgId: string, employeeId?: string) =>
    ["people", orgId, "portal-admin", "access", employeeId ?? "all"] as const,
  addresses: (orgId: string, employeeId: string) =>
    ["people", orgId, "portal-admin", "addresses", employeeId] as const,
  candidates: (orgId: string) => ["people", orgId, "portal-admin", "candidates"] as const,
  links: (orgId: string) => ["people", orgId, "portal-admin", "links"] as const,
};

export const portalAccessQueryOptions = (orgId: string, employeeId?: string) =>
  queryOptions({
    queryKey: portalAdminKeys.access(orgId, employeeId),
    queryFn: () => listPortalAccessFn({ data: { employeeId } }),
  });

export function usePortalAccess(orgId: string, employeeId?: string, enabled = true) {
  return useQuery({ ...portalAccessQueryOptions(orgId, employeeId), enabled });
}

export function useInviteAddresses(orgId: string, employeeId: string, enabled: boolean) {
  return useQuery({
    queryKey: portalAdminKeys.addresses(orgId, employeeId),
    queryFn: () => getPortalInviteAddressesFn({ data: { employeeId } }),
    enabled,
  });
}

export function useBulkInviteCandidates(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: portalAdminKeys.candidates(orgId),
    queryFn: () => getBulkInviteCandidatesFn(),
    enabled,
  });
}

export function useMemberEmployeeLinks(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: portalAdminKeys.links(orgId),
    queryFn: () => listMemberEmployeeLinksFn(),
    enabled,
  });
}

function useInvalidating<V, R>(orgId: string, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: portalAdminKeys.all(orgId) }),
  });
}

export function useCreatePortalInvitations(orgId: string) {
  return useInvalidating(orgId, (items: { employeeId: string; email: string }[]) =>
    createPortalInvitationsFn({ data: { items } }),
  );
}

export function useResendPortalInvitation(orgId: string) {
  return useInvalidating(orgId, (invitationId: string) =>
    resendPortalInvitationFn({ data: { invitationId } }),
  );
}

export function useRevokePortalInvitation(orgId: string) {
  return useInvalidating(orgId, (invitationId: string) =>
    revokePortalInvitationFn({ data: { invitationId } }),
  );
}

export function useRevokeEmployeeAccount(orgId: string) {
  return useInvalidating(orgId, (employeeId: string) =>
    revokeEmployeeAccountFn({ data: { employeeId } }),
  );
}

export function useLinkMemberEmployee(orgId: string) {
  return useInvalidating(orgId, (v: { membershipId: string; employeeId: string }) =>
    linkMemberEmployeeFn({ data: v }),
  );
}

export function useUnlinkMemberEmployee(orgId: string) {
  return useInvalidating(orgId, (membershipId: string) =>
    unlinkMemberEmployeeFn({ data: { membershipId } }),
  );
}
