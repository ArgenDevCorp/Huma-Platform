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

/** The parts of a free-text area: `,`, `;` and `/` separate several areas. */
function areaParts(area: string): Set<string> {
  return new Set(
    area
      .split(/[,;/]/)
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Whether a free-text area names at least one department, like the database decides who sees an
 * area task in «Mis pendientes» (private.onboarding_area_matches): the whole text or one of its
 * parts equals a department name, case-insensitively. Empty text matches nothing.
 */
export function areaMatchesDepartment(
  area: string,
  departments: readonly { name: string }[],
): boolean {
  const whole = area.trim().toLowerCase();
  if (!whole) return false;
  const parts = areaParts(area);
  return departments.some((d) => {
    const name = d.name.trim().toLowerCase();
    return !!name && (name === whole || parts.has(name));
  });
}

/**
 * Person options: people of the chosen area(s) first, then everyone else; each with its area as
 * hint. `area` may list several areas separated by `,`, `;` or `/`. With `noPortal`, people
 * outside `noPortal.withAccess` get its label added to the hint (they have no «Mis pendientes»).
 */
export function personOptions(
  people: readonly { id: string; name: string; dept: string }[],
  area: string,
  noPortal?: { withAccess: ReadonlySet<string>; label: string } | null,
): ComboOption[] {
  const areas = areaParts(area);
  const inArea = (p: { dept: string }) => areas.has(p.dept.trim().toLowerCase());
  const hint = (p: { id: string; dept: string }) =>
    noPortal && !noPortal.withAccess.has(p.id)
      ? [p.dept, noPortal.label].filter(Boolean).join(" · ")
      : p.dept;
  return [...people]
    .sort((a, b) => Number(inArea(b)) - Number(inArea(a)) || a.name.localeCompare(b.name, "es"))
    .map((p) => ({ value: p.id, label: p.name, hint: hint(p) }));
}
