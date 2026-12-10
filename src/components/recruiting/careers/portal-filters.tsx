import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useT } from "@/lib/i18n";
import {
  QUERY_MAX,
  searchBoxAfterUrlChange,
  type PortalFacets,
  type PortalFilters as Filters,
} from "@/lib/recruiting/portal-filters";
import type { WorkMode } from "@/lib/recruiting/posting-facts";

const SELECT =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Props = {
  filters: Filters;
  facets: PortalFacets;
  /** Postings left with the current filters. */
  results: number;
  active: number;
  onChange: (next: Filters) => void;
  /** Accent of the portal, for the sheet (it renders outside the portal frame). */
  accent?: { className: string; style?: CSSProperties };
};

/**
 * Search and filters of the portal (P1.2): native controls, state in the URL, counts per option
 * and a polite announcement of the result. On phones the selects open in a sheet behind a
 * "Filtros (n)" button; the search box stays visible.
 */
export function PortalFilterBar({ filters, facets, results, active, onChange, accent }: Props) {
  const { t } = useT();
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(filters.q ?? "");
  const latest = useRef(filters);
  latest.current = filters;
  // Last q the box sent or adopted from the URL: tells the echo of its own search apart.
  const lastSent = useRef<string | null>(filters.q ?? "");
  const send = (next: Filters) => {
    lastSent.current = next.q ?? "";
    onChange(next);
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  // The URL follows the box after a short pause (typing does not add history entries).
  useEffect(() => {
    if ((latest.current.q ?? "") === query.trim()) return;
    const timer = window.setTimeout(
      () => sendRef.current({ ...latest.current, q: query.trim() || undefined }),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [query]);
  // Back/forward or "Limpiar filtros" change the URL: the box follows. The echo of its own
  // search does not, so a letter typed while the navigation confirms is kept.
  useEffect(() => {
    const urlQuery = filters.q ?? "";
    setQuery((current) => searchBoxAfterUrlChange(current, urlQuery, lastSent.current));
    lastSent.current = urlQuery;
  }, [filters.q]);
  const selects = active - (filters.q ? 1 : 0);
  const hasFacets = facets.area.length > 1 || facets.loc.length > 1 || facets.mode.length > 1;

  const controls = (where: "bar" | "sheet") => (
    <>
      {facets.area.length > 1 && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${prefix}-${where}-area`}>{t("careersPortal.filters.area")}</Label>
          <select
            id={`${prefix}-${where}-area`}
            className={SELECT}
            value={filters.area ?? ""}
            onChange={(event) => onChange({ ...filters, area: event.target.value || undefined })}
          >
            <option value="">{t("careersPortal.filters.any")}</option>
            {facets.area.map((option) => (
              <option key={option.value} value={option.value}>
                {t("careersPortal.filters.option", { label: option.value, count: option.count })}
              </option>
            ))}
          </select>
        </div>
      )}
      {facets.loc.length > 1 && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${prefix}-${where}-loc`}>{t("careersPortal.filters.location")}</Label>
          <select
            id={`${prefix}-${where}-loc`}
            className={SELECT}
            value={filters.loc ?? ""}
            onChange={(event) => onChange({ ...filters, loc: event.target.value || undefined })}
          >
            <option value="">{t("careersPortal.filters.any")}</option>
            {facets.loc.map((option) => (
              <option key={option.value} value={option.value}>
                {t("careersPortal.filters.option", { label: option.value, count: option.count })}
              </option>
            ))}
          </select>
        </div>
      )}
      {facets.mode.length > 1 && (
        <fieldset className="grid gap-1.5 sm:col-span-full">
          <legend className="mb-1.5 text-sm font-medium">{t("careersPortal.filters.mode")}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {facets.mode.map((option) => {
              const checked = filters.mode?.includes(option.value) ?? false;
              const toggle = (next: boolean) => {
                const set = new Set<WorkMode>(filters.mode ?? []);
                if (next) set.add(option.value);
                else set.delete(option.value);
                onChange({ ...filters, mode: set.size ? [...set] : undefined });
              };
              return (
                <label
                  key={option.value}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={checked}
                    onChange={(event) => toggle(event.target.checked)}
                  />
                  {t("careersPortal.filters.option", {
                    label: t(`atsUi.facts.workMode.${option.value}`),
                    count: option.count,
                  })}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );

  return (
    <section aria-label={t("careersPortal.filters.label")} className="space-y-3">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send({ ...filters, q: query.trim() || undefined });
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Label htmlFor={`${prefix}-q`} className="sr-only">
            {t("careersPortal.filters.search")}
          </Label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={`${prefix}-q`}
            type="search"
            enterKeyHint="search"
            maxLength={QUERY_MAX}
            className="h-11 bg-card pl-9"
            placeholder={t("careersPortal.filters.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {hasFacets && (
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 sm:hidden"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {selects > 0
              ? t("careersPortal.filters.openCount", { count: selects })
              : t("careersPortal.filters.open")}
          </Button>
        )}
      </form>
      {hasFacets && (
        <div className="hidden gap-4 sm:grid sm:grid-cols-2 sm:items-end">{controls("bar")}</div>
      )}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p role="status" aria-live="polite" className="text-sm font-medium">
          {t("careersPortal.filters.results", { count: results })}
        </p>
        {active > 0 && (
          <Button
            type="button"
            variant="link"
            className="h-11 px-0"
            onClick={() => {
              setQuery("");
              send({});
            }}
          >
            {t("careersPortal.filters.clear")}
          </Button>
        )}
      </div>
      {hasFacets && (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className={`max-h-[85dvh] overflow-y-auto ${accent?.className ?? ""}`}
            style={accent?.style}
          >
            <SheetHeader>
              <SheetTitle>{t("careersPortal.filters.open")}</SheetTitle>
              <SheetDescription className="sr-only">
                {t("careersPortal.filters.label")}
              </SheetDescription>
            </SheetHeader>
            {/* The modal hides the bar's status from screen readers: the sheet announces too. */}
            <p role="status" aria-live="polite" className="sr-only">
              {t("careersPortal.filters.results", { count: results })}
            </p>
            <div className="mt-4 grid gap-4">{controls("sheet")}</div>
            <div className="mt-6 grid gap-2">
              <Button type="button" className="min-h-11" onClick={() => setOpen(false)}>
                {t("careersPortal.filters.apply", { count: results })}
              </Button>
              {selects > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => onChange({ q: filters.q })}
                >
                  {t("careersPortal.filters.clear")}
                </Button>
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
