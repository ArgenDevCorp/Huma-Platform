import { describe, expect, it } from "vitest";
import {
  buildForest,
  chainTo,
  defaultCollapsed,
  expandTo,
  focusArea,
  layoutForest,
  searchPeople,
} from "./tree";
import type { OrgChartPerson } from "./types";

const p = (
  id: string,
  managerId: string | null,
  departmentId = "d1",
  extra: Partial<OrgChartPerson> = {},
): OrgChartPerson => ({
  id,
  fullName: `Person ${id}`,
  position: null,
  departmentId,
  departmentName: departmentId.toUpperCase(),
  location: null,
  managerId,
  ...extra,
});

const people = [
  p("ceo", null, "mgmt"),
  p("cto", "ceo", "tech"),
  p("dev1", "cto", "tech", { fullName: "Ángela Pérez", position: "Backend Developer" }),
  p("dev2", "cto", "tech"),
  p("cfo", "ceo", "fin"),
  p("acc", "cfo", "fin"),
  p("solo", null, "ops"),
];

const opts = { nodeWidth: 100, nodeHeight: 50, gapX: 20, gapY: 30 };

describe("buildForest", () => {
  it("builds multiple roots, depths and direct report counts", () => {
    const f = buildForest(people);
    expect(f.roots.map((r) => r.person.id)).toEqual(["ceo", "solo"]);
    expect(f.byId.get("ceo")!.reports).toBe(2);
    expect(f.byId.get("cto")!.reports).toBe(2);
    expect(f.byId.get("dev1")!.depth).toBe(2);
    expect(f.orphans).toEqual([]);
    expect(f.cycles).toEqual([]);
  });

  it("treats a manager outside the list (e.g. exited) as a root with a warning", () => {
    const f = buildForest([p("a", "gone"), p("b", "a")]);
    expect(f.roots.map((r) => r.person.id)).toEqual(["a"]);
    expect(f.orphans).toEqual(["a"]);
    expect(f.byId.get("b")!.depth).toBe(1);
  });

  it("breaks cycles defensively and keeps every person", () => {
    const f = buildForest([p("a", "c"), p("b", "a"), p("c", "b"), p("self", "self")]);
    expect(f.cycles.sort()).toEqual(["a", "self"]);
    expect(f.byId.size).toBe(4);
    expect(f.roots.map((r) => r.person.id).sort()).toEqual(["a", "self"]);
    expect(chainTo(f, "c")).toEqual(["a", "b", "c"]);
  });

  it("handles a very deep chain without recursion", () => {
    const deep = [p("n0", null)];
    for (let i = 1; i < 5000; i++) deep.push(p(`n${i}`, `n${i - 1}`));
    const f = buildForest(deep);
    expect(f.byId.get("n4999")!.depth).toBe(4999);
    const l = layoutForest(f, { ...opts, collapsed: new Set() });
    expect(l.nodes).toHaveLength(5000);
  });
});

describe("search and focus", () => {
  const f = buildForest(people);

  it("searches name or position ignoring accents and case", () => {
    expect(searchPeople(f, "angela").map((x) => x.id)).toEqual(["dev1"]);
    expect(searchPeople(f, "BACKEND").map((x) => x.id)).toEqual(["dev1"]);
    expect(searchPeople(f, "  ")).toEqual([]);
  });

  it("focuses an area with its manager chain dimmed", () => {
    const { visible, dimmed } = focusArea(f, "fin");
    expect([...visible].sort()).toEqual(["acc", "ceo", "cfo"]);
    expect([...dimmed]).toEqual(["ceo"]);
  });

  it("collapses below the second level and expands the path to a match", () => {
    const collapsed = defaultCollapsed(f);
    expect([...collapsed].sort()).toEqual(["cfo", "cto"]);
    expect([...expandTo(f, collapsed, "dev1")]).toEqual(["cfo"]);
  });
});

describe("layoutForest", () => {
  const f = buildForest(people);

  it("lays out only visible nodes and centers parents over children", () => {
    const l = layoutForest(f, { ...opts, collapsed: defaultCollapsed(f) });
    expect(l.nodes.map((n) => n.node.person.id).sort()).toEqual(["ceo", "cfo", "cto", "solo"]);
    const cto = l.pos.get("cto")!;
    const cfo = l.pos.get("cfo")!;
    expect(l.pos.get("ceo")!.x).toBe((cto.x + cfo.x) / 2);
    expect(l.nodes.find((n) => n.node.person.id === "cto")!.collapsed).toBe(true);
    expect(l.edges).toHaveLength(2);
    expect(l.height).toBe(130);
  });

  it("respects the area filter", () => {
    const { visible } = focusArea(f, "tech");
    const l = layoutForest(f, { ...opts, collapsed: new Set(), visible });
    expect(l.nodes.map((n) => n.node.person.id).sort()).toEqual(["ceo", "cto", "dev1", "dev2"]);
  });
});

describe("expandTo from the default collapse (search leaving an area focus)", () => {
  it("opens only the chain to the person and keeps other branches collapsed", () => {
    const f = buildForest(people);
    const next = expandTo(f, defaultCollapsed(f), "dev1");
    expect(next.has("cto")).toBe(false);
    expect(next.has("cfo")).toBe(true);
    const layout = layoutForest(f, { ...opts, collapsed: next });
    const ids = layout.nodes.map((n) => n.node.person.id);
    expect(ids).toContain("dev1");
    expect(ids).not.toContain("acc");
  });
});
