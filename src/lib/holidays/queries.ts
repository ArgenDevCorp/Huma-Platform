/**
 * Holidays query keys and queryOptions (B17 T6). Under the people root so they are dropped with
 * the people cache when the signed-in user changes.
 */
import { queryOptions } from "@tanstack/react-query";
import {
  getHolidayCatalogFn,
  getTimeOffSettingsFn,
  listCalendarHolidaysFn,
  listHolidayRegionsFn,
  listLocationRegionsFn,
} from "@/lib/holidays.functions";

export type Lang = "es" | "en";

export const holidayKeys = {
  all: (orgId: string) => ["people", orgId, "holidays"] as const,
  regions: (orgId: string) => ["people", orgId, "holidays", "regions"] as const,
  settings: (orgId: string) => ["people", orgId, "holidays", "settings"] as const,
  locations: (orgId: string) => ["people", orgId, "holidays", "locations"] as const,
  catalog: (
    orgId: string,
    year: number,
    locationId: string | null,
    subdivisionCode: string | null,
    lang: Lang,
  ) => ["people", orgId, "holidays", "catalog", year, locationId, subdivisionCode, lang] as const,
  calendar: (orgId: string, from: string, to: string, lang: Lang) =>
    ["people", orgId, "holidays", "calendar", from, to, lang] as const,
};

export const holidayRegionsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: holidayKeys.regions(orgId),
    queryFn: () => listHolidayRegionsFn(),
    staleTime: 60 * 60 * 1000,
  });

export const timeOffSettingsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: holidayKeys.settings(orgId), queryFn: () => getTimeOffSettingsFn() });

export const locationRegionsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: holidayKeys.locations(orgId), queryFn: () => listLocationRegionsFn() });

export const holidayCatalogQueryOptions = (
  orgId: string,
  year: number,
  locationId: string | null,
  subdivisionCode: string | null,
  lang: Lang,
) =>
  queryOptions({
    queryKey: holidayKeys.catalog(orgId, year, locationId, subdivisionCode, lang),
    queryFn: () => getHolidayCatalogFn({ data: { year, locationId, subdivisionCode, lang } }),
  });

export const calendarHolidaysQueryOptions = (orgId: string, from: string, to: string, lang: Lang) =>
  queryOptions({
    queryKey: holidayKeys.calendar(orgId, from, to, lang),
    queryFn: () => listCalendarHolidaysFn({ data: { from, to, lang } }),
  });
