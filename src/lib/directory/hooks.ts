/** React Query hooks of the portal directory, calendar and news, and their dashboard settings. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getDirectoryContactFn,
  getDirectoryProfileFn,
  getDirectorySettingsFn,
  getPortalCalendarFn,
  getPortalDirectoryFn,
  getPortalPostsFn,
  saveDirectoryProfileFn,
  saveDirectorySettingsFn,
  updateDirectoryContactFn,
} from "@/lib/directory.functions";
import {
  deleteCompanyPostFn,
  listCompanyPostsFn,
  saveCompanyPostFn,
  setCompanyPostPublishedFn,
} from "@/lib/news.functions";
import { useActiveOrg } from "@/lib/people/hooks";
import type { DirectoryProfilePatch, DirectorySettings } from "./types";

/** Portal keys live under ["portal", orgId] so switching company or logging out drops them. */
export const directoryKeys = {
  directory: (orgId: string) => ["portal", orgId, "directory"] as const,
  profile: (orgId: string) => ["portal", orgId, "directory-profile"] as const,
  calendar: (orgId: string, from: string, to: string) =>
    ["portal", orgId, "calendar", from, to] as const,
  posts: (orgId: string) => ["portal", orgId, "posts"] as const,
  settings: (orgId: string) => ["directory-settings", orgId] as const,
  contact: (orgId: string, employeeId: string) => ["directory-contact", orgId, employeeId] as const,
  news: (orgId: string) => ["company-posts", orgId] as const,
};

// Portal ---------------------------------------------------------------------------------------

export const usePortalDirectory = (orgId: string) =>
  useQuery({
    queryKey: directoryKeys.directory(orgId),
    queryFn: () => getPortalDirectoryFn(),
    enabled: !!orgId,
  });

export const useDirectoryProfile = (orgId: string) =>
  useQuery({
    queryKey: directoryKeys.profile(orgId),
    queryFn: () => getDirectoryProfileFn(),
    enabled: !!orgId,
  });

export function useSaveDirectoryProfile(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: DirectoryProfilePatch) => saveDirectoryProfileFn({ data: patch }),
    onSuccess: (profile) => {
      qc.setQueryData(directoryKeys.profile(orgId), profile);
      void qc.invalidateQueries({ queryKey: directoryKeys.directory(orgId) });
      void qc.invalidateQueries({ queryKey: ["portal", orgId, "calendar"] });
    },
  });
}

export const usePortalCalendar = (orgId: string, from: string, to: string) =>
  useQuery({
    queryKey: directoryKeys.calendar(orgId, from, to),
    queryFn: () => getPortalCalendarFn({ data: { from, to } }),
    enabled: !!orgId,
  });

export const usePortalPosts = (orgId: string) =>
  useQuery({
    queryKey: directoryKeys.posts(orgId),
    queryFn: () => getPortalPostsFn(),
    enabled: !!orgId,
  });

// Dashboard ------------------------------------------------------------------------------------

export function useDirectorySettings(enabled: boolean) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: directoryKeys.settings(orgId),
    queryFn: () => getDirectorySettingsFn(),
    enabled: enabled && !!orgId,
  });
}

export function useSaveDirectorySettings() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<DirectorySettings>) => saveDirectorySettingsFn({ data: patch }),
    onSuccess: (settings) => {
      qc.setQueryData(directoryKeys.settings(orgId), settings);
      // An owner/admin who is also an employee sees the change in their own portal right away.
      void qc.invalidateQueries({ queryKey: directoryKeys.directory(orgId) });
      void qc.invalidateQueries({ queryKey: directoryKeys.profile(orgId) });
      void qc.invalidateQueries({ queryKey: ["portal", orgId, "calendar"] });
    },
  });
}

export function useDirectoryContact(employeeId: string, enabled: boolean) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: directoryKeys.contact(orgId, employeeId),
    queryFn: () => getDirectoryContactFn({ data: { employeeId } }),
    enabled: enabled && !!orgId && !!employeeId,
  });
}

export function useUpdateDirectoryContact(employeeId: string) {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (whatsapp: string | null) =>
      updateDirectoryContactFn({ data: { employeeId, whatsapp } }),
    onSuccess: (contact) => qc.setQueryData(directoryKeys.contact(orgId, employeeId), contact),
  });
}

export function useCompanyPosts(enabled: boolean) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: directoryKeys.news(orgId),
    queryFn: () => listCompanyPostsFn(),
    enabled: enabled && !!orgId,
  });
}

function useInvalidateNews() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: directoryKeys.news(orgId) }),
      qc.invalidateQueries({ queryKey: directoryKeys.posts(orgId) }),
    ]);
}

export function useSaveCompanyPost() {
  const invalidate = useInvalidateNews();
  return useMutation({
    mutationFn: (input: { id: string | null; title: string; body: string; pinned?: boolean }) =>
      saveCompanyPostFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useSetCompanyPostPublished() {
  const invalidate = useInvalidateNews();
  return useMutation({
    mutationFn: (input: { id: string; published: boolean }) =>
      setCompanyPostPublishedFn({ data: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteCompanyPost() {
  const invalidate = useInvalidateNews();
  return useMutation({
    mutationFn: (id: string) => deleteCompanyPostFn({ data: { id } }),
    onSuccess: invalidate,
  });
}
