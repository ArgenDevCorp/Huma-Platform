import { describe, expect, it } from "vitest";
import {
  byDateHolidaysFirst,
  holidaysFirst,
  locationMatches,
  parseLocationParam,
  parseTypesParam,
  toggleTypeFilter,
  typeVisible,
  typesParam,
} from "./filters";
import { countryFlag } from "./holidays";

describe("category filter (select to filter)", () => {
  it("nothing selected shows every category", () => {
    expect(typeVisible([], "birthday")).toBe(true);
    expect(typeVisible([], "holiday")).toBe(true);
  });

  it("selecting shows only the selected ones", () => {
    const one = toggleTypeFilter([], "birthday");
    expect(one).toEqual(["birthday"]);
    expect(typeVisible(one, "birthday")).toBe(true);
    expect(typeVisible(one, "holiday")).toBe(false);
    const two = toggleTypeFilter(one, "holiday");
    expect(two).toEqual(["holiday", "birthday"]);
    expect(toggleTypeFilter(two, "birthday")).toEqual(["holiday"]);
    expect(toggleTypeFilter(["holiday"], "holiday")).toEqual([]);
  });

  it("URL round trip drops unknown and repeated values", () => {
    expect(parseTypesParam("birthday,nope,holiday,birthday")).toEqual(["holiday", "birthday"]);
    expect(parseTypesParam(undefined)).toEqual([]);
    expect(parseTypesParam(42)).toEqual([]);
    expect(typesParam([])).toBeUndefined();
    expect(typesParam(["company", "holiday"])).toBe("holiday,company");
  });

  it("location param accepts only ids", () => {
    expect(parseLocationParam("4f8b1c2e-1d2a-4c3b-9e8f-0a1b2c3d4e5f")).toBe(
      "4f8b1c2e-1d2a-4c3b-9e8f-0a1b2c3d4e5f",
    );
    expect(parseLocationParam("x")).toBeUndefined();
    expect(parseLocationParam(1)).toBeUndefined();
  });
});

describe("location filter", () => {
  const where: Record<string, string> = { ana: "caba", beto: "cba" };
  const loc = (id: string) => where[id];

  it("people events and absences follow the person's location", () => {
    const auto = true;
    expect(locationMatches({ type: "birthday", employeeId: "ana", auto }, "caba", loc)).toBe(true);
    expect(locationMatches({ type: "birthday", employeeId: "beto", auto }, "caba", loc)).toBe(
      false,
    );
    expect(locationMatches({ type: "absence", employeeId: "beto", auto }, "cba", loc)).toBe(true);
    expect(locationMatches({ type: "hire", employeeId: null, auto }, "cba", loc)).toBe(false);
  });

  it("events stored by the company always show, whatever their category", () => {
    for (const type of ["birthday", "anniversary", "firstMonth", "hire", "exit"] as const) {
      expect(locationMatches({ type }, "caba", loc)).toBe(true);
    }
  });

  it("company events, key dates and holidays are not filtered here", () => {
    expect(locationMatches({ type: "company" }, "caba", loc)).toBe(true);
    expect(locationMatches({ type: "blackout" }, "caba", loc)).toBe(true);
    expect(locationMatches({ type: "holiday" }, "caba", loc)).toBe(true);
  });

  it("no location selected shows everything", () => {
    expect(locationMatches({ type: "birthday", employeeId: "beto", auto: true }, "", loc)).toBe(
      true,
    );
    expect(locationMatches({ type: "birthday", employeeId: "beto", auto: true }, null, loc)).toBe(
      true,
    );
  });
});

describe("holidays first", () => {
  it("inside a day", () => {
    const evs = [
      { id: "a", type: "birthday" },
      { id: "h", type: "holiday" },
      { id: "c", type: "company" },
    ];
    expect(holidaysFirst(evs).map((e) => e.id)).toEqual(["h", "a", "c"]);
  });

  it("across days: by date, holidays first on each date, stable otherwise", () => {
    const evs = [
      { id: "b2", type: "birthday", date: "2026-12-08" },
      { id: "x1", type: "company", date: "2026-12-01" },
      { id: "h2", type: "holiday", date: "2026-12-08" },
      { id: "a2", type: "absence", date: "2026-12-08" },
    ];
    expect(byDateHolidaysFirst(evs).map((e) => e.id)).toEqual(["x1", "h2", "b2", "a2"]);
  });
});

describe("countryFlag", () => {
  it("builds the regional-indicator pair", () => {
    expect(countryFlag("AR")).toBe("🇦🇷");
    expect(countryFlag("uy")).toBe("🇺🇾");
  });
  it("returns null for anything that is not two letters", () => {
    expect(countryFlag(null)).toBeNull();
    expect(countryFlag("ARG")).toBeNull();
    expect(countryFlag("A1")).toBeNull();
  });
});
