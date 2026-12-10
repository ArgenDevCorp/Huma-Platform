/** Saved menu order (`localStorage["huma-menu-order"]`) and its B22 migration (decision 23). */
export type MenuItem = { id: string; label: string; enabled?: boolean };

const LEGACY = new Set(["payroll", "records"]);

/** The saved value is user-controlled (`localStorage`): entries without a string id are dropped. */
function isMenuItem(value: unknown): value is MenuItem {
  return typeof value === "object" && value !== null && typeof (value as MenuItem).id === "string";
}

/**
 * `payroll` and `records` become one `people` at the position of the first one found. It stays
 * visible unless both were hidden. An existing `people` wins and the old ids are dropped.
 */
export function migrateMenuOrder(saved: readonly unknown[]): MenuItem[] {
  const order = saved.filter(isMenuItem);
  const legacy = order.filter((o) => LEGACY.has(o.id));
  if (legacy.length === 0) return order.length === saved.length ? (saved as MenuItem[]) : order;
  const hasPeople = order.some((o) => o.id === "people");
  const enabled = legacy.some((o) => o.enabled !== false);
  const out: MenuItem[] = [];
  let placed = hasPeople;
  for (const item of order) {
    if (!LEGACY.has(item.id)) {
      out.push(item);
      continue;
    }
    if (placed) continue;
    placed = true;
    out.push({ id: "people", label: "Personas", ...(enabled ? {} : { enabled: false }) });
  }
  return out;
}

/**
 * Items added to the menu after an order was saved (Selección, Organigrama, Recibos) join it
 * right after the closest item that precedes them in the default order, visible. Otherwise the
 * preferences would not list them and the sidebar would push them to the end.
 */
export function withMissingMenuItems(
  order: readonly MenuItem[],
  defaults: readonly { id: string; label?: string }[],
): MenuItem[] {
  const out = [...order];
  const has = new Set(out.map((o) => o.id));
  defaults.forEach((item, index) => {
    if (has.has(item.id)) return;
    const before = defaults
      .slice(0, index)
      .reverse()
      .find((d) => has.has(d.id));
    const at = before ? out.findIndex((o) => o.id === before.id) + 1 : 0;
    out.splice(at, 0, { id: item.id, label: item.label ?? item.id });
    has.add(item.id);
  });
  return out.length === order.length ? (order as MenuItem[]) : out;
}
