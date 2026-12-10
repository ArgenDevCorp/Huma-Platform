import { describe, expect, it } from "vitest";
import {
  filterPostings,
  foldText,
  portalSearch,
  portalSearchParams,
  searchBoxAfterUrlChange,
  searchFilters,
  type FilterableJob,
} from "./portal-filters";

const jobs: FilterableJob[] = [
  {
    title: "Desarrolladora backend",
    department: "Tecnología",
    location: "Córdoba, Argentina",
    work_mode: "remote",
  },
  {
    title: "Analista de datos",
    department: "Tecnología",
    location: "Rosario, Argentina",
    work_mode: "hybrid",
  },
  {
    title: "Vendedor",
    department: "Comercial",
    location: "Córdoba, Argentina",
    work_mode: "onsite",
  },
  { title: "Pasante", department: null, location: null, work_mode: null },
];

describe("portal search params", () => {
  it("keeps known values, caps text and drops the rest", () => {
    expect(
      portalSearch({
        q: `  dev   ${"x".repeat(200)}`,
        area: "Tecnología",
        mode: "remote,office,hybrid",
        source: "linkedin",
        utm_source: "x",
      }),
    ).toEqual({
      q: `dev ${"x".repeat(96)}`,
      area: "Tecnología",
      mode: "hybrid,remote",
      source: "linkedin",
    });
    expect(portalSearch({ mode: "office", source: "evil", q: "   " })).toEqual({});
    expect(portalSearch({ mode: ["remote"] })).toEqual({ mode: "remote" });
    expect(searchFilters({ q: "dev", mode: "remote,office", source: "copy" })).toEqual({
      q: "dev",
      mode: ["remote"],
    });
  });

  it("writes the modes as one comma list", () => {
    expect(portalSearchParams({ q: "dev", mode: ["onsite", "remote"], source: "copy" })).toEqual({
      q: "dev",
      mode: "onsite,remote",
      source: "copy",
    });
    expect(portalSearch(portalSearchParams({ mode: ["onsite", "remote"] }))).toEqual({
      mode: "onsite,remote",
    });
  });
});

describe("filtering", () => {
  it("matches every word, without accents or case", () => {
    expect(foldText("Córdoba")).toBe("cordoba");
    expect(filterPostings(jobs, { q: "cordoba DESARROLLADORA" }).jobs.map((j) => j.title)).toEqual([
      "Desarrolladora backend",
    ]);
    expect(filterPostings(jobs, { q: "tecnologia" }).jobs).toHaveLength(2);
  });

  it("combines area, location and any of the modes", () => {
    const result = filterPostings(jobs, {
      area: "Tecnología",
      loc: "Córdoba, Argentina",
      mode: ["remote", "onsite"],
    });
    expect(result.jobs.map((j) => j.title)).toEqual(["Desarrolladora backend"]);
    expect(result.active).toBe(4);
  });

  it("counts each option with the other filters applied", () => {
    const { facets } = filterPostings(jobs, { area: "Tecnología" });
    // The area facet ignores its own filter.
    expect(facets.area).toEqual([
      { value: "Comercial", count: 1 },
      { value: "Tecnología", count: 2 },
    ]);
    expect(facets.loc).toEqual([
      { value: "Córdoba, Argentina", count: 1 },
      { value: "Rosario, Argentina", count: 1 },
    ]);
    expect(facets.mode).toEqual([
      { value: "onsite", count: 0 },
      { value: "hybrid", count: 1 },
      { value: "remote", count: 1 },
    ]);
  });

  it("drops filters that point at nothing on the page", () => {
    const result = filterPostings(jobs, { area: "Legales", loc: "Lima, Perú" });
    expect(result.filters).toEqual({});
    expect(result.jobs).toHaveLength(4);
    expect(result.active).toBe(0);
  });

  it("can leave nothing for a search", () => {
    expect(filterPostings(jobs, { q: "astronauta" }).jobs).toEqual([]);
  });
});

describe("search box and URL", () => {
  /** Replays the component's bookkeeping: what the box shows and what it last sent/adopted. */
  function box(initial = "") {
    let text = initial;
    let lastSent: string | null = initial;
    return {
      type: (value: string) => (text = value),
      send: () => (lastSent = text.trim()),
      url: (q: string) => {
        text = searchBoxAfterUrlChange(text, q, lastSent);
        lastSent = q;
      },
      get text() {
        return text;
      },
    };
  }

  it("keeps a letter typed while its own search was confirming", () => {
    const b = box();
    b.type("abc");
    b.send();
    b.type("abcd"); // before the router confirms "abc"
    b.url("abc"); // the echo
    expect(b.text).toBe("abcd");
  });

  it("follows back/forward and external clears", () => {
    const b = box();
    b.type("abc");
    b.send();
    b.url("abc");
    b.type("abcd");
    b.send();
    b.url("abcd");
    b.url("abc"); // back
    expect(b.text).toBe("abc");
    b.url(""); // "Limpiar filtros"
    expect(b.text).toBe("");
    b.url("abc"); // back again: the stale value is not an echo any more
    expect(b.text).toBe("abc");
  });

  it("keeps trailing spaces of the same query", () => {
    expect(searchBoxAfterUrlChange("abc ", "abc", null)).toBe("abc ");
  });
});
