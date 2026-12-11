/**
 * Search of /dashboard/templates: the tab is in the URL so the document template editor's
 * "Volver" lands on Documentos.
 */
export const TEMPLATES_TABS = ["templates", "documents", "blocks", "history"] as const;
export type TemplatesTab = (typeof TEMPLATES_TABS)[number];
export type TemplatesSearch = { tab?: TemplatesTab };

export function parseTemplatesSearch(raw: Record<string, unknown>): TemplatesSearch {
  // "templates" is the default: left out of the URL.
  return { tab: TEMPLATES_TABS.find((tab) => tab !== "templates" && tab === raw.tab) };
}

/** The tab shown: history is for owners and admins only, anyone else gets the mail templates. */
export function templatesTab(tab: TemplatesTab | undefined, isAdmin: boolean): TemplatesTab {
  if (tab === "history" && !isAdmin) return "templates";
  return tab ?? "templates";
}
