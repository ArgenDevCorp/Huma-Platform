import { describe, expect, it } from "vitest";
import type { CalendarHoliday } from "@/lib/holidays/types";
import { inicioHolidays } from "./service";

const day = (over: Partial<CalendarHoliday>): CalendarHoliday => ({
  date: "2026-12-08",
  name: "Inmaculada Concepción de María",
  kind: "holiday",
  scope: "national",
  status: "confirmed",
  locationIds: null,
  appliesWithoutLocation: true,
  countryCode: null,
  ...over,
});

describe("inicioHolidays", () => {
  const names = new Map([
    ["loc-caba", "Buenos Aires"],
    ["loc-cba", "Córdoba"],
  ]);

  it("leaves agreement days out (they only apply to people with that agreement)", () => {
    const out = inicioHolidays(
      [day({}), day({ date: "2026-11-06", name: "Día del Bancario", scope: "agreement" })],
      names,
    );
    expect(out.map((h) => h.name)).toEqual(["Inmaculada Concepción de María"]);
    expect(out[0].places).toBeNull();
  });

  it("names the locations of provincial days and marks provisional ones", () => {
    const [h] = inicioHolidays(
      [
        day({
          date: "2026-11-10",
          name: "Día de la Tradición",
          scope: "subdivision",
          status: "provisional",
          locationIds: ["loc-caba", "loc-cba"],
          appliesWithoutLocation: false,
        }),
      ],
      names,
    );
    expect(h.places).toEqual(["Buenos Aires", "Córdoba"]);
    expect(h.provisional).toBe(true);
  });
});
