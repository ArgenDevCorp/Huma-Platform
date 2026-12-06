/**
 * Coverage heat map (B18, decision 19): one row per group, one column per day of a month.
 * Controlled month (Calendar: `month` + `onMonthChange`, no own arrows) or uncontrolled
 * (Absences: `initialMonth`, own previous / next / today). The data is requested only when the
 * view is open (no SSR preload).
 */
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/lib/i18n";
import { useCoverageGrid } from "@/lib/coverage/hooks";
import {
  BUCKET_CLASS,
  bucketFor,
  buildMatrix,
  cellAriaParts,
  monthBounds,
  type CoverageMatrix,
} from "@/lib/coverage/heatmap";
import type { CoverageGroupKind } from "@/lib/coverage/types";
import type { OrgCatalog } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import { CoverageLegend } from "./coverage-legend";
import { CoverageDayDialog, ruleLabel, type CoverageDaySelection } from "./coverage-day-dialog";

export type CoverageMonth = { year: number; month: number };

const ALL = "__all__";

type Props = {
  departments: OrgCatalog["departments"];
  locations: OrgCatalog["locations"];
  month?: CoverageMonth;
  onMonthChange?: (m: CoverageMonth) => void;
  initialMonth?: CoverageMonth;
  today?: string;
};

function shift(m: CoverageMonth, delta: number): CoverageMonth {
  const d = new Date(Date.UTC(m.year, m.month + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

export function CoverageHeatmap(props: Props) {
  const { t, lang } = useT();
  const controlled = !!props.month && !!props.onMonthChange;
  const [ownMonth, setOwnMonth] = useState<CoverageMonth>(
    props.initialMonth ?? { year: new Date().getFullYear(), month: new Date().getMonth() },
  );
  const month = controlled ? props.month! : ownMonth;
  const [kind, setKind] = useState<CoverageGroupKind>("department");
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [selection, setSelection] = useState<CoverageDaySelection | null>(null);

  const { from, to } = monthBounds(month.year, month.month);
  const grid = useCoverageGrid(from, to, kind, departmentId, locationId);

  const matrix = useMemo<CoverageMatrix | null | "error">(() => {
    if (!grid.data || grid.data.tooLarge) return null;
    try {
      return buildMatrix(grid.data, lang);
    } catch {
      return "error";
    }
  }, [grid.data, lang]);

  const monthLabel = new Intl.DateTimeFormat(lang, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(month.year, month.month, 1)));

  const todayMonth = props.today
    ? { year: Number(props.today.slice(0, 4)), month: Number(props.today.slice(5, 7)) - 1 }
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {!controlled && (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label={t("coverage.nav.prev")}
              onClick={() => setOwnMonth(shift(month, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold capitalize">
              {monthLabel}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("coverage.nav.next")}
              onClick={() => setOwnMonth(shift(month, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {todayMonth && (
              <Button variant="ghost" size="sm" onClick={() => setOwnMonth(todayMonth)}>
                {t("coverage.nav.today")}
              </Button>
            )}
          </div>
        )}
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">{t("coverage.groupBy.label")}</span>
          <Select value={kind} onValueChange={(v) => setKind(v as CoverageGroupKind)}>
            <SelectTrigger className="w-48" aria-label={t("coverage.groupBy.label")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="department">{t("coverage.groupBy.department")}</SelectItem>
              <SelectItem value="manager">{t("coverage.groupBy.manager")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">
            {t("coverage.filters.department")}
          </span>
          <Select
            value={departmentId ?? ALL}
            onValueChange={(v) => setDepartmentId(v === ALL ? null : v)}
          >
            <SelectTrigger className="w-48" aria-label={t("coverage.filters.department")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("coverage.filters.allDepartments")}</SelectItem>
              {props.departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <span className="block text-xs text-muted-foreground">
            {t("coverage.filters.location")}
          </span>
          <Select
            value={locationId ?? ALL}
            onValueChange={(v) => setLocationId(v === ALL ? null : v)}
          >
            <SelectTrigger className="w-48" aria-label={t("coverage.filters.location")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("coverage.filters.allLocations")}</SelectItem>
              {props.locations.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {[l.city, l.country].filter(Boolean).join(", ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <CoverageLegend />

      {grid.isLoading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("coverage.loading")}
        </div>
      ) : grid.isError || matrix === "error" ? (
        <div className="flex items-center gap-3 py-10 text-sm text-destructive">
          {t("coverage.error")}
          <Button size="sm" variant="outline" onClick={() => grid.refetch()}>
            {t("coverage.retry")}
          </Button>
        </div>
      ) : grid.data?.tooLarge ? (
        <p className="py-10 text-sm text-muted-foreground">
          {t("coverage.tooLarge", { count: String(grid.data.cellCount) })}
        </p>
      ) : !matrix || matrix.rows.length === 0 ? (
        <p className="py-10 text-sm text-muted-foreground">{t("coverage.empty")}</p>
      ) : (
        <Grid matrix={matrix} onOpen={setSelection} todayIso={props.today} />
      )}

      <CoverageDayDialog kind={kind} selection={selection} onClose={() => setSelection(null)} />
    </div>
  );
}

function Grid({
  matrix,
  onOpen,
  todayIso,
}: {
  matrix: CoverageMatrix;
  onOpen: (s: CoverageDaySelection) => void;
  todayIso?: string;
}) {
  const { t, lang } = useT();
  const [focus, setFocus] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const dayHead = new Intl.DateTimeFormat(lang, { weekday: "narrow", timeZone: "UTC" });

  const move = (r: number, c: number) => {
    const nr = Math.max(0, Math.min(matrix.rows.length - 1, r));
    const nc = Math.max(0, Math.min(matrix.days.length - 1, c));
    setFocus({ r: nr, c: nc });
    refs.current.get(`${nr}:${nc}`)?.focus();
  };

  const onKey = (e: KeyboardEvent, r: number, c: number) => {
    const map: Record<string, [number, number]> = {
      ArrowRight: [r, c + 1],
      ArrowLeft: [r, c - 1],
      ArrowDown: [r + 1, c],
      ArrowUp: [r - 1, c],
      Home: [r, 0],
      End: [r, matrix.days.length - 1],
    };
    const to = map[e.key];
    if (to) {
      e.preventDefault();
      move(to[0], to[1]);
    }
  };

  return (
    <div className="overflow-x-auto rounded-md border">
      <table
        role="grid"
        aria-label={t("coverage.title")}
        className="border-separate border-spacing-0 text-xs"
      >
        <thead>
          <tr role="row">
            <th
              role="columnheader"
              className="sticky left-0 top-0 z-20 min-w-44 border-b bg-background px-2 py-1 text-left"
            >
              <span className="sr-only">{t("coverage.groupBy.label")}</span>
            </th>
            {matrix.days.map((d) => {
              const n = new Date(`${d}T00:00:00Z`);
              return (
                <th
                  key={d}
                  role="columnheader"
                  className={cn(
                    "sticky top-0 z-10 w-9 min-w-9 border-b bg-background px-0.5 py-1 text-center font-medium",
                    d === todayIso && "text-primary",
                  )}
                >
                  <div className="text-[10px] uppercase text-muted-foreground">
                    {dayHead.format(n)}
                  </div>
                  <div>{n.getUTCDate()}</div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((row, r) => (
            <tr key={row.id} role="row">
              <th
                role="rowheader"
                scope="row"
                className="sticky left-0 z-10 max-w-56 border-b bg-background px-2 py-1 text-left font-medium"
              >
                <div className="truncate">{row.name}</div>
                {row.rule && (
                  <div className="text-[10px] font-normal text-muted-foreground">
                    {ruleLabel(row.rule, t)}
                  </div>
                )}
              </th>
              {matrix.days.map((d, c) => {
                const cell = row.cells[c];
                const blackouts = row.blackouts[c];
                const active = focus.r === r && focus.c === c;
                let label: string;
                if (!cell) {
                  label = t("coverage.cell.labelEmpty", { group: row.name, date: d });
                } else {
                  const parts = cellAriaParts(cell, row.rule, lang);
                  if (cell.nonWorking === "holiday") {
                    label = t("coverage.cell.labelHoliday", { group: row.name, date: parts.date });
                  } else if (cell.nonWorking) {
                    label = t("coverage.cell.labelOff", { group: row.name, date: parts.date });
                  } else {
                    label = t("coverage.cell.label", {
                      group: row.name,
                      date: parts.date,
                      available: parts.available,
                      scheduled: parts.scheduled,
                      pct: parts.pct,
                    });
                    if (parts.hasRule && row.rule) {
                      label += `, ${t("coverage.cell.min", { min: ruleLabel(row.rule, t) })}`;
                      if (parts.breached) label += `, ${t("coverage.cell.below")}`;
                    }
                  }
                  if (blackouts) label += `, ${blackouts.map((b) => b.name).join(", ")}`;
                }
                const bucket = cell ? bucketFor(cell) : null;
                return (
                  <td key={d} role="gridcell" className="relative border-b p-0.5">
                    {blackouts && (
                      <span
                        aria-hidden
                        className="absolute inset-x-0 top-0 h-1 bg-amber-500"
                        title={blackouts.map((b) => b.name).join(", ")}
                      />
                    )}
                    <button
                      type="button"
                      ref={(el) => {
                        if (el) refs.current.set(`${r}:${c}`, el);
                        else refs.current.delete(`${r}:${c}`);
                      }}
                      tabIndex={active ? 0 : -1}
                      aria-label={label}
                      disabled={!cell}
                      onFocus={() => setFocus({ r, c })}
                      onKeyDown={(e) => onKey(e, r, c)}
                      onClick={() =>
                        cell &&
                        onOpen({
                          groupId: row.id,
                          groupName: row.name,
                          rule: row.rule,
                          cell,
                          blackouts: blackouts ?? [],
                        })
                      }
                      className={cn(
                        "relative flex h-8 w-8 items-center justify-center rounded-sm text-[10px] font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        bucket ? BUCKET_CLASS[bucket] : "bg-transparent",
                        cell?.breached && "border-2 border-red-600",
                      )}
                    >
                      {cell && !cell.nonWorking && cell.pct !== null ? fmt.format(cell.pct) : ""}
                      {cell?.breached && (
                        <AlertTriangle
                          aria-hidden
                          className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-white text-red-600"
                        />
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
