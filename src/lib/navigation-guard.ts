/**
 * Unsaved-changes guards (useBlocker). A navigation that only changes the search of the same
 * page (an editor's `?tab=`) keeps its panels mounted and their drafts, so it must not ask to
 * discard them; leaving the page does.
 */
export function leavesPage(
  current: { pathname: string } | undefined,
  next: { pathname: string } | undefined,
): boolean {
  if (!current || !next) return true;
  return current.pathname !== next.pathname;
}
