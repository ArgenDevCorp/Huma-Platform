/**
 * Query keys (always scoped by organization) and queryOptions factories (design 4.1). The
 * roots are dropped on user change by `USER_SCOPED_QUERY_ROOTS` in `people/cache-scope.ts`.
 */
import { queryOptions } from "@tanstack/react-query";
import { listDocumentsFn } from "@/lib/documents.functions";
import { listEmployeeFilesFn } from "@/lib/files.functions";
import { listOrgNotificationsFn } from "@/lib/org-notifications.functions";

export const filesKeys = {
  all: (orgId: string) => ["files", orgId] as const,
  employee: (orgId: string, employeeId: string) =>
    ["files", orgId, "employee", employeeId] as const,
};

export const documentsKeys = {
  all: (orgId: string) => ["documents", orgId] as const,
  list: (orgId: string) => ["documents", orgId, "list"] as const,
};

export const orgNotificationsKeys = {
  list: (orgId: string) => ["org-notifications", orgId] as const,
};

export const employeeFilesQueryOptions = (orgId: string, employeeId: string) =>
  queryOptions({
    queryKey: filesKeys.employee(orgId, employeeId),
    queryFn: () => listEmployeeFilesFn({ data: { employeeId } }),
  });

export const documentsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: documentsKeys.list(orgId), queryFn: () => listDocumentsFn() });

export const orgNotificationsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: orgNotificationsKeys.list(orgId),
    queryFn: () => listOrgNotificationsFn(),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
