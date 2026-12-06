/**
 * Admin hooks (B9). Must be used under the `/dashboard` route (active organization from its
 * context). Mutations invalidate the admin caches and, when the caller's own access or the
 * organization's timezone may have changed, `getMyAccessFn` and the router session.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  setDepartmentArchivedFn,
  setLocationArchivedFn,
  setMemberPermissionsFn,
  updateOrganizationSettingsFn,
  uploadOrganizationLogoFn,
  upsertDepartmentFn,
  upsertLocationFn,
} from "@/lib/admin.functions";
import { toFormData } from "@/lib/files/to-form-data";
import { holidayKeys } from "@/lib/holidays/queries";
import { agreementKeys } from "@/lib/labor-agreements/queries";
import { useActiveOrg } from "@/lib/people/hooks";
import { peopleKeys } from "@/lib/people/queries";
import {
  adminCatalogQueryOptions,
  adminKeys,
  orgMembersQueryOptions,
  organizationSettingsQueryOptions,
} from "./queries";
import type { OrganizationSettingsPatch } from "./schemas";
import type { OrgMemberRow, PermissionMatrix } from "./types";

/** Members with role, status, email and matrix (owner/admin only; others get 403). */
export function useOrgMembers(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...orgMembersQueryOptions(orgId), enabled: enabled && Boolean(orgId) });
}

export function useMemberPermissionsMutation() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { membershipId: string; permissions: PermissionMatrix }) =>
      setMemberPermissionsFn({ data: input }),
    onSuccess: (result, input) => {
      const members = qc.getQueryData<OrgMemberRow[]>(adminKeys.members(orgId));
      qc.setQueryData<OrgMemberRow[]>(adminKeys.members(orgId), (rows) =>
        rows?.map((r) =>
          r.membershipId === input.membershipId ? { ...r, permissions: result.permissions } : r,
        ),
      );
      void qc.invalidateQueries({ queryKey: adminKeys.members(orgId) });
      // The caller's own menu and guards depend on getMyAccessFn.
      if (members?.find((m) => m.membershipId === input.membershipId)?.isSelf ?? true) {
        void qc.invalidateQueries({ queryKey: peopleKeys.access(orgId) });
      }
    },
  });
}

export function useOrganizationSettings() {
  const { orgId } = useActiveOrg();
  return useQuery({ ...organizationSettingsQueryOptions(orgId), enabled: Boolean(orgId) });
}

export function useUpdateOrganizationSettings() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (patch: OrganizationSettingsPatch) => updateOrganizationSettingsFn({ data: patch }),
    onSuccess: (settings, patch) => {
      qc.setQueryData(adminKeys.orgSettings(orgId), settings);
      // The session (route context) carries the organization timezone.
      if (patch.timezone !== undefined) void router.invalidate();
    },
  });
}

export function useUploadOrganizationLogo() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadOrganizationLogoFn({ data: toFormData({}, file) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: adminKeys.orgSettings(orgId) }),
  });
}

/** Departments and locations with `archived`, plus their mutations (payroll:edit). */
export function useCatalog(enabled = true) {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const query = useQuery({
    ...adminCatalogQueryOptions(orgId),
    enabled: enabled && Boolean(orgId),
  });
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: adminKeys.catalog(orgId) }),
      // Selectors of the hire wizard read the people catalog.
      qc.invalidateQueries({ queryKey: peopleKeys.catalog(orgId) }),
      // B17: the region of each location (holidays) and the agreement defaults list them too.
      qc.invalidateQueries({ queryKey: holidayKeys.all(orgId) }),
      qc.invalidateQueries({ queryKey: agreementKeys.all(orgId) }),
    ]);
  const upsertDepartment = useMutation({
    mutationFn: (input: { id?: string | null; name: string }) =>
      upsertDepartmentFn({ data: input }),
    onSuccess: invalidate,
  });
  const upsertLocation = useMutation({
    mutationFn: (input: { id?: string | null; country: string; city: string }) =>
      upsertLocationFn({ data: input }),
    onSuccess: invalidate,
  });
  const setDepartmentArchived = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      setDepartmentArchivedFn({ data: input }),
    onSuccess: invalidate,
  });
  const setLocationArchived = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      setLocationArchivedFn({ data: input }),
    onSuccess: invalidate,
  });
  return { ...query, upsertDepartment, upsertLocation, setDepartmentArchived, setLocationArchived };
}
