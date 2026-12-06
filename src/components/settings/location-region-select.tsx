/**
 * Country and province of a location (B17 T8, decision 6). Shared by "Estructura" and
 * "Feriados": whoever has payroll:edit or absences:edit may change it (`canEdit`); the RPC
 * checks again.
 */
import { useMemo } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useHolidayMutations, useHolidayRegions, useLocationRegions } from "@/lib/holidays/hooks";
import type { LocationRegionRow } from "@/lib/holidays/types";
import { peopleErrorCode } from "@/lib/people/types";
import { cn } from "@/lib/utils";

/** Countries offered (the catalog only has AR in v1; the rest keep national-free days). */
export const REGION_COUNTRIES = [
  "AR",
  "BO",
  "BR",
  "CL",
  "CO",
  "CR",
  "EC",
  "ES",
  "MX",
  "PE",
  "PY",
  "US",
  "UY",
  "VE",
] as const;

export function useCountryName() {
  const { lang } = useT();
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([lang === "en" ? "en" : "es"], { type: "region" });
    } catch {
      names = null;
    }
    return (code: string) => names?.of(code) ?? code;
  }, [lang]);
}

const selectClass =
  "h-8 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60";

export function LocationRegionSelect({
  location,
  canEdit,
  className,
}: {
  location: Pick<LocationRegionRow, "id" | "countryCode" | "subdivisionCode" | "city">;
  canEdit: boolean;
  className?: string;
}) {
  const { t } = useT();
  const countryName = useCountryName();
  const regions = useHolidayRegions();
  const { setRegion } = useHolidayMutations();
  const subs = (regions.data?.regions ?? []).filter((r) => r.countryCode === location.countryCode);
  const save = (countryCode: string | null, subdivisionCode: string | null) =>
    setRegion.mutate(
      { locationId: location.id, countryCode, subdivisionCode },
      {
        onSuccess: () => toast.success(t("holidays.regions.saved")),
        onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
      },
    );
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <select
        className={selectClass}
        aria-label={`${t("holidays.regions.country")} · ${location.city}`}
        value={location.countryCode ?? ""}
        disabled={!canEdit || setRegion.isPending}
        onChange={(e) => save(e.target.value || null, null)}
      >
        <option value="">{t("holidays.regions.noCountry")}</option>
        {REGION_COUNTRIES.map((c) => (
          <option key={c} value={c}>
            {countryName(c)}
          </option>
        ))}
        {location.countryCode &&
          !(REGION_COUNTRIES as readonly string[]).includes(location.countryCode) && (
            <option value={location.countryCode}>{countryName(location.countryCode)}</option>
          )}
      </select>
      {subs.length > 0 && (
        <select
          className={cn(selectClass, !location.subdivisionCode && "border-amber-500")}
          aria-label={`${t("holidays.regions.subdivision")} · ${location.city}`}
          value={location.subdivisionCode ?? ""}
          disabled={!canEdit || setRegion.isPending}
          onChange={(e) => save(location.countryCode, e.target.value || null)}
        >
          <option value="">{t("holidays.regions.noSubdivision")}</option>
          {subs.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** "N sedes sin provincia" (active locations of a catalog country without subdivision). */
export function MissingRegionCount({ locations }: { locations: readonly LocationRegionRow[] }) {
  const { t } = useT();
  const regions = useHolidayRegions();
  const withRegions = new Set((regions.data?.regions ?? []).map((r) => r.countryCode));
  const missing = locations.filter(
    (l) =>
      !l.archived && (!l.countryCode || (withRegions.has(l.countryCode) && !l.subdivisionCode)),
  ).length;
  if (missing === 0) return null;
  return (
    <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
      {t("holidays.regions.missing", { count: missing })}
    </p>
  );
}

/** Region data of the locations, by id (for "Estructura"). */
export function useLocationRegionMap(enabled = true) {
  const q = useLocationRegions(enabled);
  return useMemo(
    () => ({
      rows: q.data?.locations ?? [],
      byId: new Map((q.data?.locations ?? []).map((l) => [l.id, l])),
    }),
    [q.data],
  );
}
