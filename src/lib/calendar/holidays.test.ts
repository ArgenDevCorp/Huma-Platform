import { describe, expect, it } from "vitest";
import type { CalendarHoliday } from "@/lib/holidays/types";
import { holidayCalendarEvents } from "./holidays";

const h = (
  p: Partial<CalendarHoliday> & Pick<CalendarHoliday, "date" | "name">,
): CalendarHoliday => ({
  kind: "holiday",
  scope: "national",
  status: "confirmed",
  locationIds: null,
  appliesWithoutLocation: true,
  countryCode: null,
  ...p,
});
const labels = { provisional: "provisorio", agreement: "gremio", withoutLocation: "sin sede" };
const names: Record<string, string> = { caba: "CABA", cba: "Córdoba" };
const locationName = (id: string) => names[id] ?? null;

describe("holidayCalendarEvents", () => {
  const rows = [
    h({ date: "2026-12-08", name: "Inmaculada" }),
    h({
      date: "2026-11-10",
      name: "Feriado DNU",
      scope: "subdivision",
      locationIds: ["caba", "cba"],
      appliesWithoutLocation: false,
    }),
    h({ date: "2026-11-06", name: "Día del Bancario", scope: "agreement" }),
    h({ date: "2027-03-25", name: "Jueves Santo", kind: "nonWorking", status: "provisional" }),
  ];

  it("labels: national plain, provincial with locations, union day, provisional", () => {
    const out = holidayCalendarEvents(rows, { location: null, locationName, labels });
    expect(out.map((e) => e.title)).toEqual([
      "Inmaculada",
      "Feriado DNU (CABA, Córdoba)",
      "Día del Bancario (gremio)",
      "Jueves Santo (provisorio)",
    ]);
  });

  it("filters by location: days of other locations disappear", () => {
    const out = holidayCalendarEvents(
      [
        ...rows,
        h({
          date: "2026-11-11",
          name: "Solo PBA",
          scope: "subdivision",
          locationIds: [],
          appliesWithoutLocation: true,
        }),
      ],
      { location: "cba", locationName, labels },
    );
    expect(out.map((e) => e.date)).toEqual([
      "2026-12-08",
      "2026-11-10",
      "2026-11-06",
      "2027-03-25",
    ]);
    // With one location selected the location names are not repeated.
    expect(out[1].title).toBe("Feriado DNU");
  });
});
