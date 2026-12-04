import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/lib/i18n";

type FilterId = "year" | "month" | "area" | "country" | "office";
// Each option is either a literal value (years) or a catalog key.
type FilterOption = { value: string; labelKey?: string };

const PLACEHOLDER_KEYS: Record<FilterId, string> = {
  year: "shell.filters.year",
  month: "shell.filters.month",
  area: "shell.filters.area",
  country: "shell.filters.country",
  office: "shell.filters.office",
};

const opts: Record<FilterId, FilterOption[]> = {
  year: [{ value: "2026" }, { value: "2025" }, { value: "2024" }],
  month: [
    { value: "all", labelKey: "shell.filters.all" },
    { value: "jan", labelKey: "shell.filters.months.jan" },
    { value: "feb", labelKey: "shell.filters.months.feb" },
    { value: "mar", labelKey: "shell.filters.months.mar" },
    { value: "apr", labelKey: "shell.filters.months.apr" },
    { value: "may", labelKey: "shell.filters.months.may" },
    { value: "jun", labelKey: "shell.filters.months.jun" },
  ],
  area: [
    { value: "all", labelKey: "shell.filters.allFeminine" },
    { value: "engineering", labelKey: "shell.filters.areas.engineering" },
    { value: "sales", labelKey: "shell.filters.areas.sales" },
    { value: "design", labelKey: "shell.filters.areas.design" },
    { value: "marketing", labelKey: "shell.filters.areas.marketing" },
    { value: "support", labelKey: "shell.filters.areas.support" },
    { value: "people", labelKey: "shell.filters.areas.people" },
  ],
  country: [
    { value: "all", labelKey: "shell.filters.all" },
    { value: "spain", labelKey: "shell.filters.countries.spain" },
    { value: "argentina", labelKey: "shell.filters.countries.argentina" },
    { value: "portugal", labelKey: "shell.filters.countries.portugal" },
    { value: "mexico", labelKey: "shell.filters.countries.mexico" },
    { value: "usa", labelKey: "shell.filters.countries.usa" },
    { value: "japan", labelKey: "shell.filters.countries.japan" },
    { value: "uk", labelKey: "shell.filters.countries.uk" },
    { value: "germany", labelKey: "shell.filters.countries.germany" },
  ],
  office: [
    { value: "all", labelKey: "shell.filters.allFeminine" },
    { value: "madrid", labelKey: "shell.filters.offices.madrid" },
    { value: "buenosAires", labelKey: "shell.filters.offices.buenosAires" },
    { value: "lisbon", labelKey: "shell.filters.offices.lisbon" },
    { value: "cdmx", labelKey: "shell.filters.offices.cdmx" },
    { value: "newYork", labelKey: "shell.filters.offices.newYork" },
    { value: "tokyo", labelKey: "shell.filters.offices.tokyo" },
    { value: "london", labelKey: "shell.filters.offices.london" },
    { value: "berlin", labelKey: "shell.filters.offices.berlin" },
  ],
};

export function FiltersBar() {
  const { t } = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
      {(Object.keys(opts) as FilterId[]).map((k) => (
        <Select key={k} defaultValue={opts[k][0].value}>
          <SelectTrigger className="h-9 w-[140px] capitalize">
            <SelectValue placeholder={t(PLACEHOLDER_KEYS[k])} />
          </SelectTrigger>
          <SelectContent>
            {opts[k].map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.labelKey ? t(o.labelKey) : o.value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </div>
  );
}
