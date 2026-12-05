/** Calendar and Inicio query keys (always scoped by organization) and queryOptions factories. */
import { queryOptions } from "@tanstack/react-query";
import { getHomeNewsFn, listCompanyEventsFn } from "@/lib/calendar.functions";

type Lang = "es" | "en";

export const calendarKeys = {
  all: (orgId: string) => ["calendar", orgId] as const,
  events: (orgId: string) => ["calendar", orgId, "events"] as const,
  /**
   * Under the people root on purpose: people writes (hires, exits, edits) invalidate
   * `["people", orgId]`, so Inicio refreshes with them, and the key is dropped with the people
   * cache when the signed-in user changes.
   */
  homeNews: (orgId: string, lang: Lang, today: string) =>
    ["people", orgId, "home-news", lang, today] as const,
  homeNewsAll: (orgId: string) => ["people", orgId, "home-news"] as const,
};

export const companyEventsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: calendarKeys.events(orgId), queryFn: () => listCompanyEventsFn() });

/** `today` (organization timezone) is part of the key so the week refetches after midnight. */
export const homeNewsQueryOptions = (orgId: string, lang: Lang, today: string) =>
  queryOptions({
    queryKey: calendarKeys.homeNews(orgId, lang, today),
    queryFn: () => getHomeNewsFn({ data: { lang } }),
  });
