import { describe, expect, it } from "vitest";
import { parsePeopleSearch, toPeoplePageInput, toPeopleQuery } from "./list-search";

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
      view: "history",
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
