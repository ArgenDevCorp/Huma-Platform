/** Ties the people query cache to the signed-in user (keys are scoped by organization only). */
import type { QueryClient } from "@tanstack/react-query";

const cacheOwner = new WeakMap<QueryClient, string>();

/**
 * Key roots scoped by organization but holding per-user data (B2 people; B3 files, documents
 * and org notifications, whose visibility depends on the member's module permissions; B9
 * admin data: member emails and fiscal settings visible only to owner/admin; calendar company
 * events, whose editors-only rows depend on calendar edit).
 */
export const USER_SCOPED_QUERY_ROOTS = [
  "people",
  "files",
  "documents",
  "org-notifications",
  "admin",
  "calendar",
  "payslips",
] as const;

function dropUserScoped(queryClient: QueryClient) {
  for (const root of USER_SCOPED_QUERY_ROOTS) queryClient.removeQueries({ queryKey: [root] });
}

/**
 * People keys are scoped by organization, not by user: drops every cached people query
 * when the signed-in user of this client changes. Returns true when it dropped them.
 */
export function scopePeopleCacheToUser(queryClient: QueryClient, userId: string): boolean {
  const previous = cacheOwner.get(queryClient);
  cacheOwner.set(queryClient, userId);
  if (previous === undefined || previous === userId) return false;
  dropUserScoped(queryClient);
  return true;
}

/** Logout: forget the people cache and its owner. */
export function clearPeopleCache(queryClient: QueryClient): void {
  cacheOwner.delete(queryClient);
  dropUserScoped(queryClient);
}
