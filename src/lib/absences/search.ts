/**
 * Search of /dashboard/absences: the tab is in the URL so links (notifications, Configurar) can
 * land on "Solicitudes" and open a request.
 */
export const ABSENCES_TABS = ["list", "balances", "coverage", "requests"] as const;
export type AbsencesTab = (typeof ABSENCES_TABS)[number];
export type AbsencesSearch = { tab?: AbsencesTab; request?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseAbsencesSearch(raw: Record<string, unknown>): AbsencesSearch {
  // "list" is the default: left out of the URL.
  const tab = ABSENCES_TABS.find((value) => value !== "list" && value === raw.tab);
  const request =
    tab === "requests" && typeof raw.request === "string" && UUID.test(raw.request)
      ? raw.request
      : undefined;
  return { tab, request };
}

/**
 * Open (an id) or close (undefined) a request's dialog. The open request lives only in the URL:
 * closing it drops `request`, so the same notification opens it again and a reload does not.
 */
export function withRequest(search: AbsencesSearch, request: string | undefined): AbsencesSearch {
  return { ...search, tab: request ? "requests" : search.tab, request };
}
