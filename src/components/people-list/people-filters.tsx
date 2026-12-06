/**
 * Filters of the "Personas" list (decision 4). Options come from the roster in memory; each
 * view shows only its filters. Collapsed behind a "Filtros" button on mobile (decision 29).
 */
import { useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/lib/i18n";
import { valueLabel } from "@/lib/people/display";
import { VIEW_FILTERS, type PeopleSearch } from "@/lib/people/list-search";
import { EXIT_TYPE_LABEL, LIFECYCLE_LABEL, MODALITY_LABEL } from "@/lib/people/mapping";
import { deriveLifecycle } from "@/lib/people/model";
import { EXIT_TYPES, LIFECYCLES, WORK_MODALITIES, type RosterRow } from "@/lib/people/types";
import { cn } from "@/lib/utils";

const ALL = "__all__";
const uniq = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "es"));

type FilterKey =
  | "dept"
  | "position"
  | "country"
  | "modality"
  | "joinedYear"
  | "lifecycle"
  | "exitType"
  | "reason";

export function PeopleFilters({
  search,
  rows,
  today,
  exitDetails,
  onChange,
}: {
  search: PeopleSearch;
  rows: readonly RosterRow[];
  today: string;
  exitDetails: boolean;
  onChange: (patch: Partial<PeopleSearch>) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const options = useMemo(
    () => ({
      dept: uniq(rows.map((r) => r.departmentName)),
      position: uniq(rows.map((r) => r.position)),
      country: uniq(rows.map((r) => r.country)),
      joinedYear: uniq(rows.map((r) => r.hireDate.slice(0, 4))).reverse(),
      reason: uniq(rows.map((r) => r.exitReason)),
      lifecycleSeen: new Set(rows.map((r) => deriveLifecycle(r, today))),
    }),
    [rows, today],
  );
  const keys = (VIEW_FILTERS[search.view] as FilterKey[]).filter(
    (k) => exitDetails || (k !== "exitType" && k !== "reason"),
  );
  const label: Record<FilterKey, string> = {
    dept: t("peopleList.columns.department"),
    position: t("peopleList.columns.position"),
    country: t("peopleList.columns.country"),
    modality: t("peopleList.columns.modality"),
    joinedYear: t("peopleList.filters.joinedYear"),
    lifecycle: t("peopleList.columns.lifecycle"),
    exitType: t("peopleList.columns.exitType"),
    reason: t("peopleList.columns.reason"),
  };
  const choices = (k: FilterKey): { value: string; label: string }[] => {
    switch (k) {
      case "modality":
        return WORK_MODALITIES.map((m) => ({ value: m, label: valueLabel(MODALITY_LABEL[m], t) }));
      case "lifecycle":
        return LIFECYCLES.filter((l) => options.lifecycleSeen.has(l)).map((l) => ({
          value: l,
          label: valueLabel(LIFECYCLE_LABEL[l], t),
        }));
      case "exitType":
        return EXIT_TYPES.map((e) => ({ value: e, label: valueLabel(EXIT_TYPE_LABEL[e], t) }));
      case "reason":
        return options.reason.map((r) => ({ value: r, label: valueLabel(r, t) }));
      default:
        return options[k].map((v) => ({ value: v, label: v }));
    }
  };
  const active = keys.some((k) => search[k] !== undefined);
  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5 sm:hidden"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" /> {t("peopleList.filters.toggle")}
      </Button>
      <div className={cn("flex-wrap gap-2 sm:flex", open ? "flex" : "hidden")}>
        {keys.map((k) => {
          const current = search[k];
          return (
            <Select
              key={k}
              value={current === undefined ? ALL : String(current)}
              onValueChange={(v) =>
                onChange({
                  [k]: v === ALL ? undefined : k === "joinedYear" ? Number(v) : v,
                } as Partial<PeopleSearch>)
              }
            >
              <SelectTrigger className="w-full sm:w-44" aria-label={label[k]}>
                <SelectValue placeholder={label[k]} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {label[k]}: {t("peopleList.filters.all")}
                </SelectItem>
                {choices(k).map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        })}
        {active && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange(Object.fromEntries(keys.map((k) => [k, undefined])) as Partial<PeopleSearch>)
            }
          >
            {t("peopleList.filters.clear")}
          </Button>
        )}
      </div>
    </div>
  );
}
