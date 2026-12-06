/**
 * Holidays in the Calendar (B17 T10): pure mapping from `listCalendarHolidaysFn` rows to read-only
 * calendar entries, with the location filter and the labels of decision 9:
 * - national: no extra label;
 * - provincial or company days of some locations: the names of those locations;
 * - agreement days: "union" and the day's name;
 * - "provisional" when the catalog date is not confirmed yet.
 */
import type { CalendarHoliday } from "@/lib/holidays/types";

export type HolidayCalendarEntry = { id: string; date: string; title: string };

export function holidayCalendarEvents(
  holidays: readonly CalendarHoliday[],
  opts: {
    /** Selected location, or null for "all locations". */
    location: string | null;
    locationName: (id: string) => string | null;
    labels: { provisional: string; agreement: string; withoutLocation: string };
  },
): HolidayCalendarEntry[] {
  const out: HolidayCalendarEntry[] = [];
  for (const h of holidays) {
    if (opts.location && h.locationIds !== null && !h.locationIds.includes(opts.location)) {
      continue;
    }
    const extra: string[] = [];
    if (h.scope === "agreement") extra.push(opts.labels.agreement);
    if (!opts.location && h.locationIds !== null) {
      const names = h.locationIds.map(opts.locationName).filter((n): n is string => !!n);
      if (h.appliesWithoutLocation) names.push(opts.labels.withoutLocation);
      if (names.length) extra.push(names.join(", "));
    }
    if (h.status === "provisional") extra.push(opts.labels.provisional);
    out.push({
      id: `holiday-${h.scope}-${h.date}-${h.name}`,
      date: h.date,
      title: extra.length ? `${h.name} (${extra.join(" · ")})` : h.name,
    });
  }
  return out;
}
