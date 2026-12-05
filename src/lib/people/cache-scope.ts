/** Ties the people query cache to the signed-in user (keys are scoped by organization only). */
import type { QueryClient } from "@tanstack/react-query";

const cacheOwner = new WeakMap<QueryClient, string>();

/**
 * People keys are scoped by organization, not by user: drops every cached people query
 * when the signed-in user of this client changes. Returns true when it dropped them.
 */
export function scopePeopleCacheToUser(queryClient: QueryClient, userId: string): boolean {
  const previous = cacheOwner.get(queryClient);
  cacheOwner.set(queryClient, userId);
  if (previous === undefined || previous === userId) return false;
  queryClient.removeQueries({ queryKey: ["people"] });
  return true;
}

/** Logout: forget the people cache and its owner. */
export function clearPeopleCache(queryClient: QueryClient): void {
  cacheOwner.delete(queryClient);
  queryClient.removeQueries({ queryKey: ["people"] });
}
