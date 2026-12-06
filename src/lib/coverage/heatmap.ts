/**
 * Pure helpers of the coverage heat map (B18, decisions 19 and 20): tuple expansion, color
 * buckets, month bounds and the matrix the grid renders.
 */
import type {
  CoverageBlackout,
  CoverageCell,
  CoverageCellTuple,
  CoverageGrid,
  CoverageRule,
} from "./types";

export type CoverageBucket = "off" | "full" | "high" | "mid" | "low" | "critical";
export const COVERAGE_BUCKETS: readonly CoverageBucket[] = [
  "full",
  "high",
  "mid",
  "low",
  "critical",
  "off",
];

/** One tone, darker = fewer available; red is reserved for the breach mark. */
export const BUCKET_CLASS: Record<CoverageBucket, string> = {
  full: "bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50",
  high: "bg-emerald-200 text-emerald-950 dark:bg-emerald-800/70 dark:text-emerald-50",
  mid: "bg-emerald-400 text-emerald-950 dark:bg-emerald-600 dark:text-white",
  low: "bg-emerald-700 text-white dark:bg-emerald-500 dark:text-emerald-950",
  critical: "bg-emerald-950 text-white dark:bg-emerald-300 dark:text-emerald-950",
  off: "bg-muted text-muted-foreground bg-[repeating-linear-gradient(135deg,transparent,transparent_4px,rgba(0,0,0,0.06)_4px,rgba(0,0,0,0.06)_8px)]",
};

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export function dayList(from: string, to: string): string[] {
  const out: string[] = [];
  for (let i = 0; i <= daysBetween(from, to); i++) out.push(addDays(from, i));
  return out;
}

/** Tuple -> cell. Throws when the length or a type does not match (the grid shows an error). */
export function expandCell(tuple: unknown, day: string): CoverageCell {
  if (!Array.isArray(tuple) || tuple.length !== 11) throw new Error("coverage: bad cell");
  const t = tuple as unknown[];
  for (let i = 0; i < 7; i++) {
    if (typeof t[i] !== "number") throw new Error("coverage: bad cell");
  }
  if (t[7] !== null && typeof t[7] !== "number") throw new Error("coverage: bad cell");
  if (t[8] !== null && t[8] !== "rest" && t[8] !== "holiday") throw new Error("coverage: bad cell");
  if (typeof t[9] !== "boolean" || typeof t[10] !== "boolean")
    throw new Error("coverage: bad cell");
  const [planned, scheduled, holidayOff, notStarted, absent, pending, available, pct, nw, ra, br] =
    t as CoverageCellTuple;
  return {
    day,
    planned,
    scheduled,
    holidayOff,
    notStarted,
    absent,
    pending,
    available,
    pct,
    nonWorking: nw,
    ruleApplies: ra,
    breached: br,
  };
}

/** Bucket from the exact ratio available / scheduled (never the rounded pct). */
export function bucketFor(cell: Pick<CoverageCell, "available" | "scheduled" | "nonWorking">) {
  if (cell.nonWorking || cell.scheduled <= 0) return "off" as const;
  if (cell.available >= cell.scheduled) return "full" as const;
  const r = cell.available / cell.scheduled;
  if (r >= 0.9) return "high" as const;
  if (r >= 0.75) return "mid" as const;
  if (r >= 0.5) return "low" as const;
  return "critical" as const;
}

/** First and last day (ISO) of a month; `month` is 0-based like Date. */
export function monthBounds(year: number, month: number): { from: string; to: string } {
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

export type MatrixRow = {
  id: string;
  name: string;
  rule: CoverageRule | null;
  cells: (CoverageCell | null)[];
  /** Per day index: names of the key dates that touch this group that day. */
  blackouts: (CoverageBlackout[] | null)[];
};

export type CoverageMatrix = { days: string[]; rows: MatrixRow[] };

/**
 * Expands the tuples (null stays an empty cell), sorts groups by name and maps key dates to day
 * indexes per group (department kind only: company-wide dates apply to every group).
 */
export function buildMatrix(grid: CoverageGrid, lang = "es"): CoverageMatrix {
  const days = dayList(grid.from, grid.to);
  const rows = grid.groups.map((g) => {
    const cells = days.map((d, i) => {
      const t = g.cells[i];
      return t === null || t === undefined ? null : expandCell(t, d);
    });
    const blackouts = days.map((d) => {
      const hits = grid.blackouts.filter(
        (b) =>
          b.startOn <= d &&
          b.endOn >= d &&
          (b.appliesToAll || (grid.kind === "department" && b.departmentIds.includes(g.id))),
      );
      return hits.length ? hits : null;
    });
    return { id: g.id, name: g.name, rule: g.rule, cells, blackouts };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, lang) || a.id.localeCompare(b.id));
  return { days, rows };
}

/** Values interpolated by the `coverage.cell.*` aria keys. */
export function cellAriaParts(cell: CoverageCell, rule: CoverageRule | null, lang: string) {
  const date = new Intl.DateTimeFormat(lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${cell.day}T00:00:00Z`));
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  return {
    date,
    available: fmt.format(cell.available),
    scheduled: fmt.format(cell.scheduled),
    pct: cell.pct === null ? "" : fmt.format(cell.pct),
    hasRule: !!rule && cell.ruleApplies,
    breached: cell.breached,
  };
}
