/** Table of the "Personas" list: sortable headers, name links to the profile, "⋯" per row. */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useT } from "@/lib/i18n";
import { cellText } from "@/lib/people/list-cells";
import type { PeopleColumn } from "@/lib/people/list-columns";
import type { PeopleSortKey } from "@/lib/people/list-search";
import type { RosterRow } from "@/lib/people/types";

export function PeopleTable({
  columns,
  rows,
  sort,
  onSort,
  today,
  busy,
  renderActions,
  footer,
}: {
  columns: PeopleColumn[];
  rows: RosterRow[];
  sort: { key: PeopleSortKey; asc: boolean };
  onSort: (key: PeopleSortKey) => void;
  today: string;
  busy: boolean;
  renderActions: ((row: RosterRow) => ReactNode) | null;
  /** Replaces the body when there are no rows (loading, empty, error). */
  footer: ReactNode;
}) {
  const { t } = useT();
  const ctx = { t, locale: t("payroll.locale"), today };
  return (
    <div className="overflow-x-auto rounded-lg border" aria-busy={busy}>
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((c) => {
              const active = sort.key === c.sortKey;
              const Icon = active ? (sort.asc ? ArrowUp : ArrowDown) : ArrowUpDown;
              return (
                <TableHead
                  key={c.key}
                  aria-sort={active ? (sort.asc ? "ascending" : "descending") : "none"}
                  className="whitespace-nowrap"
                >
                  <button
                    type="button"
                    className="inline-flex items-center gap-1"
                    onClick={() => onSort(c.sortKey)}
                  >
                    {t(c.labelKey)} <Icon className="h-3 w-3" />
                  </button>
                </TableHead>
              );
            })}
            {renderActions && (
              <TableHead className="text-right">{t("peopleList.columns.actions")}</TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              {columns.map((c) => (
                <TableCell key={c.key} className="whitespace-nowrap">
                  {c.key === "name" ? (
                    <Link
                      to="/dashboard/people/$employeeId"
                      params={{ employeeId: r.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {r.fullName}
                    </Link>
                  ) : (
                    cellText(r, c.key, ctx)
                  )}
                </TableCell>
              ))}
              {renderActions && <TableCell className="text-right">{renderActions(r)}</TableCell>}
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={columns.length + (renderActions ? 1 : 0)}
                className="py-8 text-center"
              >
                {footer}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
