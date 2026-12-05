/**
 * Org chart tree (B13 part A, decision 5): flat list -> forest. Pure and defensive: a manager
 * missing from the list (for example an exited one) or a cycle makes the node a root, and the
 * ids are reported in `orphans` / `cycles` so the screen can warn.
 */
import type { OrgChartPerson } from "./types";

export type OrgNode = {
  person: OrgChartPerson;
  children: OrgNode[];
  depth: number;
  /** Direct reports. */
  reports: number;
};

export type OrgForest = {
  roots: OrgNode[];
  byId: Map<string, OrgNode>;
  /** Parent id of each node in the built forest (null for roots). */
  parentOf: Map<string, string | null>;
  /** Employees whose manager is not in the list. */
  orphans: string[];
  /** Employees where a manager loop was broken (they were made roots). */
  cycles: string[];
};

const byName = (a: OrgNode, b: OrgNode) =>
  a.person.fullName.localeCompare(b.person.fullName, "es") ||
  a.person.id.localeCompare(b.person.id);

export function buildForest(people: readonly OrgChartPerson[]): OrgForest {
  const ids = new Set(people.map((p) => p.id));
  const orphans: string[] = [];
  const cycles: string[] = [];
  const parent = new Map<string, string | null>();

  for (const p of people) {
    const m = p.managerId;
    if (!m) parent.set(p.id, null);
    else if (m === p.id) {
      parent.set(p.id, null);
      cycles.push(p.id);
    } else if (!ids.has(m)) {
      parent.set(p.id, null);
      orphans.push(p.id);
    } else parent.set(p.id, m);
  }

  // Iterative cycle detection: walk up; reaching a node of the current walk is a loop.
  const state = new Map<string, 1 | 2>(); // 1 = on the current walk, 2 = done
  for (const p of people) {
    if (state.has(p.id)) continue;
    const walk: string[] = [];
    let cur: string | null = p.id;
    while (cur && !state.has(cur)) {
      state.set(cur, 1);
      walk.push(cur);
      cur = parent.get(cur) ?? null;
    }
    if (cur && state.get(cur) === 1) {
      parent.set(cur, null);
      cycles.push(cur);
    }
    for (const id of walk) state.set(id, 2);
  }

  const byId = new Map<string, OrgNode>();
  for (const p of people) byId.set(p.id, { person: p, children: [], depth: 0, reports: 0 });
  const roots: OrgNode[] = [];
  for (const p of people) {
    const node = byId.get(p.id)!;
    const par = parent.get(p.id);
    if (par) byId.get(par)!.children.push(node);
    else roots.push(node);
  }
  roots.sort(byName);
  const stack = [...roots];
  while (stack.length) {
    const n = stack.pop()!;
    n.reports = n.children.length;
    n.children.sort(byName);
    for (const c of n.children) {
      c.depth = n.depth + 1;
      stack.push(c);
    }
  }
  return { roots, byId, parentOf: parent, orphans, cycles };
}

/** Ids from the root down to `id` (inclusive); empty when `id` is unknown. */
export function chainTo(forest: OrgForest, id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let cur: string | null | undefined = id;
  while (cur && forest.byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    out.push(cur);
    cur = forest.parentOf.get(cur);
  }
  return out.reverse();
}

export function normalizeText(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** People whose name or position contains `query` (accent and case insensitive). */
export function searchPeople(forest: OrgForest, query: string, limit = 20): OrgChartPerson[] {
  const q = normalizeText(query);
  if (!q) return [];
  const out: OrgChartPerson[] = [];
  for (const node of forest.byId.values()) {
    const p = node.person;
    if (normalizeText(p.fullName).includes(q) || normalizeText(p.position ?? "").includes(q)) {
      out.push(p);
    }
  }
  out.sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));
  return out.slice(0, limit);
}

/**
 * Focus by area: the members of `departmentId` plus their manager chains up to the root. The
 * chain members of other areas are context only (`dimmed`).
 */
export function focusArea(
  forest: OrgForest,
  departmentId: string,
): { visible: Set<string>; dimmed: Set<string> } {
  const visible = new Set<string>();
  const dimmed = new Set<string>();
  for (const node of forest.byId.values()) {
    if (node.person.departmentId !== departmentId) continue;
    for (const id of chainTo(forest, node.person.id)) {
      visible.add(id);
      if (forest.byId.get(id)!.person.departmentId !== departmentId) dimmed.add(id);
    }
  }
  return { visible, dimmed };
}

/** Collapsed by default: every node with reports at depth >= `level` (roots are depth 0). */
export function defaultCollapsed(forest: OrgForest, level = 1): Set<string> {
  const out = new Set<string>();
  for (const n of forest.byId.values()) if (n.depth >= level && n.reports > 0) out.add(n.person.id);
  return out;
}

/** `collapsed` without the ancestors of `id`, so that `id` becomes visible. */
export function expandTo(
  forest: OrgForest,
  collapsed: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(collapsed);
  const chain = chainTo(forest, id);
  for (const ancestor of chain.slice(0, -1)) next.delete(ancestor);
  return next;
}

export type LaidOutNode = {
  node: OrgNode;
  x: number;
  y: number;
  /** Has children hidden because it is collapsed. */
  collapsed: boolean;
  /** Children shown under it (after collapse and area filter). */
  shownChildren: number;
};
export type LaidOutEdge = { from: string; to: string };
export type Layout = {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
  pos: Map<string, { x: number; y: number }>;
};

export type LayoutOptions = {
  nodeWidth: number;
  nodeHeight: number;
  gapX: number;
  gapY: number;
  collapsed: ReadonlySet<string>;
  /** When set, only these ids are laid out. */
  visible?: ReadonlySet<string> | null;
};

/**
 * Top-down layout of the visible nodes: leaves get consecutive slots and each parent is
 * centered over its children. Coordinates are the top-left corner of the node box.
 */
export function layoutForest(forest: OrgForest, opts: LayoutOptions): Layout {
  const { nodeWidth, nodeHeight, gapX, gapY, collapsed, visible } = opts;
  const slot = nodeWidth + gapX;
  const row = nodeHeight + gapY;
  const nodes: LaidOutNode[] = [];
  const edges: LaidOutEdge[] = [];
  const pos = new Map<string, { x: number; y: number }>();
  let nextLeaf = 0;
  let maxDepth = 0;

  const isShown = (n: OrgNode) => !visible || visible.has(n.person.id);
  const shownKids = (n: OrgNode) => n.children.filter(isShown);

  // Iterative post-order so deep chains cannot overflow the stack.
  type Frame = { n: OrgNode; kids: OrgNode[]; i: number; xs: number[] };
  const frame = (n: OrgNode): Frame => ({
    n,
    kids: collapsed.has(n.person.id) ? [] : shownKids(n),
    i: 0,
    xs: [],
  });
  for (const root of forest.roots.filter(isShown)) {
    const stack: Frame[] = [frame(root)];
    while (stack.length) {
      const f = stack[stack.length - 1];
      if (f.i < f.kids.length) {
        stack.push(frame(f.kids[f.i++]));
        continue;
      }
      stack.pop();
      const x = f.xs.length ? (f.xs[0] + f.xs[f.xs.length - 1]) / 2 : nextLeaf++ * slot;
      const y = f.n.depth * row;
      maxDepth = Math.max(maxDepth, f.n.depth);
      pos.set(f.n.person.id, { x, y });
      nodes.push({
        node: f.n,
        x,
        y,
        collapsed: collapsed.has(f.n.person.id) && shownKids(f.n).length > 0,
        shownChildren: f.kids.length,
      });
      for (const k of f.kids) edges.push({ from: f.n.person.id, to: k.person.id });
      if (stack.length) stack[stack.length - 1].xs.push(x);
    }
  }
  return {
    nodes,
    edges,
    pos,
    width: Math.max(0, nextLeaf * slot - gapX),
    height: nodes.length ? (maxDepth + 1) * row - gapY : 0,
  };
}
