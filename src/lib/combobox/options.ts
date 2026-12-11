/**
 * Options of a combobox (pure). The list always opens complete (the search box starts empty, so
 * nothing is filtered by the current value) and the current value is part of it, also when it
 * is not in the catalog (a legacy free-text area, a renamed department).
 */
export type ComboOption = { value: string; label: string; hint?: string };

/** Unique options with the current value added (first) when the catalog does not have it. */
export function optionsWithCurrent(
  options: readonly ComboOption[],
  current: { value: string; label?: string } | null,
): ComboOption[] {
  const seen = new Set<string>();
  const out: ComboOption[] = [];
  for (const o of options) {
    if (!o.value || seen.has(o.value)) continue;
    seen.add(o.value);
    out.push(o);
  }
  if (current?.value && !seen.has(current.value)) {
    out.unshift({ value: current.value, label: current.label?.trim() || current.value });
  }
  return out;
}

/** Area options: the departments by name, case-insensitively unique, sorted. */
export function areaOptions(departments: readonly { name: string }[]): ComboOption[] {
  const byKey = new Map<string, string>();
  for (const d of departments) {
    const name = d.name.trim();
    if (name && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  }
  return [...byKey.values()]
    .sort((a, b) => a.localeCompare(b, "es"))
    .map((name) => ({ value: name, label: name }));
}

/**
 * Person options: people of the chosen area(s) first, then everyone else; each with its area as
 * hint. `area` may list several areas separated by `,`, `;` or `/`.
 */
export function personOptions(
  people: readonly { id: string; name: string; dept: string }[],
  area: string,
): ComboOption[] {
  const areas = new Set(
    area
      .split(/[,;/]/)
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
  );
  const inArea = (p: { dept: string }) => areas.has(p.dept.trim().toLowerCase());
  return [...people]
    .sort((a, b) => Number(inArea(b)) - Number(inArea(a)) || a.name.localeCompare(b.name, "es"))
    .map((p) => ({ value: p.id, label: p.name, hint: p.dept }));
}
