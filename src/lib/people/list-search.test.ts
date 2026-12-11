import { describe, expect, it } from "vitest";
import {
  DEFAULT_PEOPLE_SEARCH,
  parsePeopleSearch,
  peopleSearchStorageKey,
  recallPeopleSearch,
  rememberPeopleSearch,
  toPeoplePageInput,
  toPeopleQuery,
} from "./list-search";

describe("parsePeopleSearch", () => {
  it("falls back to defaults", () => {
    expect(parsePeopleSearch({})).toEqual({ view: "current", q: "", page: 1 });
    expect(parsePeopleSearch({ view: "nope", page: "-3", sort: "x", modality: "zzz" })).toEqual({
      view: "current",
      q: "",
      page: 1,
    });
    expect(parsePeopleSearch({ page: 0 }).page).toBe(1);
    expect(parsePeopleSearch({ q: "a".repeat(300) }).q).toHaveLength(100);
  });
  it("keeps only the filters of the view", () => {
    const s = parsePeopleSearch({
      view: "current",
      dept: "RRHH",
      reason: "x",
      lifecycle: "exited",
    });
    expect(s).toEqual({ view: "current", q: "", page: 1, dept: "RRHH" });
    expect(parsePeopleSearch({ view: "exits", reason: "x", joinedYear: "2024" })).toMatchObject({
      reason: "x",
      joinedYear: 2024,
    });
  });
});

describe("legacy views", () => {
  it("aliases the old Historial view to Todos, keeping its filters", () => {
    expect(
      parsePeopleSearch({ view: "history", dept: "RRHH", lifecycle: "exited", page: "2" }),
    ).toEqual({ view: "all", q: "", page: 2, dept: "RRHH", lifecycle: "exited" });
  });
  it("ignores prototype keys", () => {
    expect(parsePeopleSearch({ view: "toString" }).view).toBe("current");
    expect(parsePeopleSearch({ view: "__proto__" }).view).toBe("current");
  });
});

describe("toPeopleQuery", () => {
  it("uses the default sort of each view", () => {
    expect(toPeopleQuery(parsePeopleSearch({ view: "all" })).sort).toEqual({
      key: "fileNumber",
      asc: true,
    });
    expect(toPeopleQuery(parsePeopleSearch({ view: "exits" })).sort).toEqual({
      key: "name",
      asc: true,
    });
    expect(toPeopleQuery(parsePeopleSearch({ sort: "hireDate", dir: "desc" })).sort).toEqual({
      key: "hireDate",
      asc: false,
    });
  });
  it("never sends exit filters outside exits", () => {
    const q = toPeopleQuery({
      view: "all",
      q: "",
      page: 1,
      exitType: "resignation",
      reason: "x",
    });
    expect(q.filters).toEqual({});
  });
  it("drops exit filters and sorts without exit details (no 403 on shared links)", () => {
    const search = parsePeopleSearch({
      view: "exits",
      sort: "exitType",
      exitType: "resignation",
      reason: "x",
      dept: "Ventas",
    });
    expect(toPeopleQuery(search, false)).toMatchObject({
      filters: { departmentName: "Ventas" },
      sort: { key: "name", asc: true },
    });
    expect(toPeopleQuery(search, true)).toMatchObject({
      filters: { departmentName: "Ventas", exitType: "resignation", reason: "x" },
      sort: { key: "exitType", asc: true },
    });
  });
  it("builds the page input with 25 rows", () => {
    expect(toPeoplePageInput(parsePeopleSearch({ page: "3" }))).toMatchObject({
      page: 3,
      pageSize: 25,
    });
  });
});

describe("people list search memory (PL-12)", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      m,
    };
  };

  it("returns the list as the user left it, per organization", () => {
    const s = memory();
    const search = parsePeopleSearch({
      view: "exits",
      q: "ana",
      page: 3,
      sort: "exitDate",
      dir: "desc",
      exitType: "termination",
    });
    rememberPeopleSearch(s, "org-1", search);
    expect(recallPeopleSearch(s, "org-1")).toEqual(search);
    expect(recallPeopleSearch(s, "org-2")).toEqual(DEFAULT_PEOPLE_SEARCH);
  });

  it("falls back to the default list on missing, broken or tampered values", () => {
    const s = memory();
    expect(recallPeopleSearch(undefined, "org-1")).toEqual(DEFAULT_PEOPLE_SEARCH);
    expect(recallPeopleSearch(s, null)).toEqual(DEFAULT_PEOPLE_SEARCH);
    s.setItem(peopleSearchStorageKey("org-1"), "{not json");
    expect(recallPeopleSearch(s, "org-1")).toEqual(DEFAULT_PEOPLE_SEARCH);
    s.setItem(peopleSearchStorageKey("org-1"), "[1,2]");
    expect(recallPeopleSearch(s, "org-1")).toEqual(DEFAULT_PEOPLE_SEARCH);
    s.setItem(
      peopleSearchStorageKey("org-1"),
      JSON.stringify({ view: "nope", page: -4, sort: "salary", reason: "x" }),
    );
    expect(recallPeopleSearch(s, "org-1")).toEqual(DEFAULT_PEOPLE_SEARCH);
  });

  it("never throws when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => rememberPeopleSearch(blocked, "org-1", DEFAULT_PEOPLE_SEARCH)).not.toThrow();
    expect(recallPeopleSearch(blocked, "org-1")).toEqual(DEFAULT_PEOPLE_SEARCH);
  });
});
