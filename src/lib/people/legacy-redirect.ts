/** Old `/dashboard/records?person=` links → new people routes (B22 decision 21). */
import type { RosterRow } from "./types";
import { parseFileNumber } from "./mapping";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LegacyTarget = { to: "detail"; id: string } | { to: "list"; q?: string };

/** The value never builds a path: it is an id from `rows` (or a uuid) or the list search text. */
export function resolveLegacyPerson(
  value: string | undefined,
  rows: Pick<RosterRow, "id" | "fileNumber" | "fullName">[],
): LegacyTarget {
  const v = (value ?? "").trim();
  if (!v) return { to: "list" };
  if (UUID.test(v)) return { to: "detail", id: v.toLowerCase() };
  const num = parseFileNumber(v);
  if (num !== null) {
    const hit = rows.find((r) => r.fileNumber === num);
    if (hit) return { to: "detail", id: hit.id };
  }
  const byName = rows.filter((r) => r.fullName.toLowerCase() === v.toLowerCase());
  if (byName.length === 1) return { to: "detail", id: byName[0].id };
  return { to: "list", q: v.slice(0, 100) };
}
