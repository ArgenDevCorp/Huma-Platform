/**
 * Ajustes → Feriados (B17 T8): catalog by year and region, company days, per-date exceptions of
 * non-working days, the company defaults and the province of each location. Visible with
 * calendar:view or absences:view; editable with calendar:edit or absences:edit (UI gating only,
 * every RPC checks again).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import {
  useHolidayAccess,
  useHolidayCatalog,
  useHolidayMutations,
  useHolidayRegions,
  useLocationRegions,
  useTimeOffSettings,
} from "@/lib/holidays/hooks";
import type { CatalogRow, LocationRegionRow } from "@/lib/holidays/types";
import { CATALOG_COUNTRIES } from "@/lib/holidays/regions";
import { useOrgToday } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import {
  LocationRegionSelect,
  MissingRegionCount,
  REGION_COUNTRIES,
  useCountryName,
} from "./location-region-select";

const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60";

type DayDraft = {
  id: string | null;
  onDate: string;
  name: string;
  kind: "holiday" | "non_working";
  locationId: string;
};

function useErrorToast() {
  const { t } = useT();
  return (err: unknown) => toast.error(t(`people.errors.${peopleErrorCode(err)}`));
}

function locationLabel(l: Pick<LocationRegionRow, "city" | "country">) {
  return [l.city, l.country].filter(Boolean).join(", ");
}

function SettingsCard({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const countryName = useCountryName();
  const { canEditLedgerStart } = useHolidayAccess();
  const settings = useTimeOffSettings();
  const regions = useHolidayRegions();
  const { saveSettings } = useHolidayMutations();
  const onError = useErrorToast();
  const today = useOrgToday();
  const year = Number(today.slice(0, 4));
  const s = settings.data;
  if (!s) return <div className="h-24 animate-pulse rounded-2xl bg-muted/50" />;
  const subs = (regions.data?.regions ?? []).filter((r) => r.countryCode === s.defaultCountryCode);
  const save = (patch: Parameters<typeof saveSettings.mutate>[0]) =>
    saveSettings.mutate(patch, {
      onSuccess: () => toast.success(t("holidays.settings.saved")),
      onError,
    });
  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start gap-3">
        <Switch
          id="observe-non-working"
          checked={s.observeNonWorking}
          disabled={!canEdit || saveSettings.isPending}
          onCheckedChange={(v) => save({ observeNonWorking: v })}
        />
        <div>
          <Label htmlFor="observe-non-working">{t("holidays.settings.observeNonWorking")}</Label>
          <p className="text-xs text-muted-foreground">
            {t("holidays.settings.observeNonWorkingHelp")}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="default-country">{t("holidays.settings.defaultCountry")}</Label>
          <select
            id="default-country"
            className={selectClass}
            value={s.defaultCountryCode}
            disabled={!canEdit || saveSettings.isPending}
            onChange={(e) => save({ defaultCountryCode: e.target.value })}
          >
            {REGION_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {countryName(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="default-subdivision">{t("holidays.settings.defaultSubdivision")}</Label>
          <select
            id="default-subdivision"
            className={selectClass}
            value={s.defaultSubdivisionCode ?? ""}
            disabled={!canEdit || saveSettings.isPending || subs.length === 0}
            onChange={(e) => save({ defaultSubdivisionCode: e.target.value || null })}
          >
            <option value="">{t("holidays.regions.noSubdivision")}</option>
            {subs.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{t("holidays.settings.defaultHelp")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ledger-start">{t("holidays.settings.ledgerStartYear")}</Label>
          <select
            id="ledger-start"
            className={selectClass}
            value={s.ledgerStartYear}
            disabled={!canEditLedgerStart || saveSettings.isPending}
            onChange={(e) => save({ ledgerStartYear: Number(e.target.value) })}
          >
            {Array.from(
              new Set([s.ledgerStartYear, ...Array.from({ length: 6 }, (_, i) => year - 5 + i)]),
            )
              .sort()
              .map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
          </select>
          <p className="text-xs text-muted-foreground">{t("holidays.settings.ledgerStartHelp")}</p>
        </div>
      </div>
    </Card>
  );
}

function ScopeBadges({ row, locations }: { row: CatalogRow; locations: LocationRegionRow[] }) {
  const { t } = useT();
  const loc = row.locationId ? locations.find((l) => l.id === row.locationId) : undefined;
  return (
    <span className="flex flex-wrap gap-1">
      <Badge variant="outline" className="font-normal">
        {t(`holidays.scope.${row.scope}`)}
        {loc ? ` · ${locationLabel(loc)}` : ""}
      </Badge>
      <Badge variant="secondary" className="font-normal">
        {t(`holidays.kind.${row.kind}`)}
      </Badge>
      {row.status === "provisional" && (
        <Badge variant="outline" className="border-amber-500 font-normal text-amber-700">
          {t("holidays.provisional")}
        </Badge>
      )}
      {!row.applies && (
        <Badge variant="outline" className="font-normal text-muted-foreground">
          {t("holidays.notObserved")}
        </Badge>
      )}
      {row.duplicatesCatalog && (
        <Badge variant="outline" className="border-amber-500 font-normal text-amber-700">
          {t("holidays.duplicate")}
        </Badge>
      )}
    </span>
  );
}

function DayForm({
  draft,
  locations,
  onDone,
}: {
  draft: DayDraft;
  locations: LocationRegionRow[];
  onDone: () => void;
}) {
  const { t } = useT();
  const { upsertDay } = useHolidayMutations();
  const onError = useErrorToast();
  const [d, setD] = useState(draft);
  const id = d.id ?? "new";
  return (
    <form
      className="grid grid-cols-1 gap-3 rounded-md border p-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!d.onDate || !d.name.trim()) {
          toast.error(t("holidays.days.required"));
          return;
        }
        upsertDay.mutate(
          {
            id: d.id,
            holiday: {
              onDate: d.onDate,
              name: d.name.trim(),
              kind: d.kind,
              locationId: d.locationId || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(t("holidays.days.saved"));
              onDone();
            },
            onError,
          },
        );
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`day-date-${id}`} required>
          {t("holidays.days.date")}
        </Label>
        <Input
          id={`day-date-${id}`}
          type="date"
          required
          value={d.onDate}
          onChange={(e) => setD({ ...d, onDate: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`day-name-${id}`} required>
          {t("holidays.days.name")}
        </Label>
        <Input
          id={`day-name-${id}`}
          required
          maxLength={120}
          value={d.name}
          onChange={(e) => setD({ ...d, name: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`day-kind-${id}`}>{t("holidays.days.kind")}</Label>
        <select
          id={`day-kind-${id}`}
          className={selectClass}
          value={d.kind}
          onChange={(e) => setD({ ...d, kind: e.target.value as DayDraft["kind"] })}
        >
          <option value="non_working">{t("holidays.kind.nonWorking")}</option>
          <option value="holiday">{t("holidays.kind.holiday")}</option>
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`day-location-${id}`}>{t("holidays.days.location")}</Label>
        <select
          id={`day-location-${id}`}
          className={selectClass}
          value={d.locationId}
          onChange={(e) => setD({ ...d, locationId: e.target.value })}
        >
          <option value="">{t("holidays.days.allLocations")}</option>
          {locations
            .filter((l) => !l.archived || l.id === d.locationId)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {locationLabel(l)}
              </option>
            ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2">{t("holidays.days.help")}</p>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("holidays.cancel")}
        </Button>
        <Button type="submit" disabled={upsertDay.isPending}>
          {t("holidays.save")}
        </Button>
      </div>
    </form>
  );
}

function OverrideSelect({ row, canEdit }: { row: CatalogRow; canEdit: boolean }) {
  const { t } = useT();
  const { setOverride } = useHolidayMutations();
  const onError = useErrorToast();
  const value = row.override === null ? "" : row.override ? "yes" : "no";
  return (
    <select
      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
      aria-label={`${t("holidays.override.label")} · ${row.name}`}
      value={value}
      disabled={!canEdit || setOverride.isPending}
      onChange={(e) =>
        setOverride.mutate(
          {
            holidayId: row.id,
            observed: e.target.value === "" ? null : e.target.value === "yes",
          },
          { onError },
        )
      }
    >
      <option value="">{t("holidays.override.default")}</option>
      <option value="yes">{t("holidays.override.yes")}</option>
      <option value="no">{t("holidays.override.no")}</option>
    </select>
  );
}

export function HolidaysSection({ canEdit }: { canEdit: boolean }) {
  const { t, lang } = useT();
  const countryName = useCountryName();
  const { canEditRegion } = useHolidayAccess();
  const today = useOrgToday();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [region, setRegion] = useState("");
  const [editing, setEditing] = useState<DayDraft | null>(null);
  const regions = useHolidayRegions();
  const locationsQ = useLocationRegions();
  const locations = locationsQ.data?.locations ?? [];
  const locationId = region.startsWith("loc:") ? region.slice(4) : null;
  const subdivisionCode = region.startsWith("sub:") ? region.slice(4) : null;
  const catalog = useHolidayCatalog(year, locationId, subdivisionCode);
  const { deleteDay } = useHolidayMutations();
  const onError = useErrorToast();
  const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const data = catalog.data;
  const countryWithoutData = data && !CATALOG_COUNTRIES.includes(data.region.countryCode);

  return (
    <div className="space-y-4">
      <SettingsCard canEdit={canEdit} />

      <Card className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[8rem_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="holidays-year">{t("holidays.year")}</Label>
            <select
              id="holidays-year"
              className={selectClass}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {Array.from({ length: 5 }, (_, i) => Number(today.slice(0, 4)) - 1 + i).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="holidays-region">{t("holidays.region")}</Label>
            <select
              id="holidays-region"
              className={selectClass}
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            >
              <option value="">{t("holidays.defaultRegion")}</option>
              <optgroup label={t("holidays.locations")}>
                {locations
                  .filter((l) => !l.archived)
                  .map((l) => (
                    <option key={l.id} value={`loc:${l.id}`}>
                      {locationLabel(l)}
                    </option>
                  ))}
              </optgroup>
              <optgroup label={t("holidays.provinces")}>
                {(regions.data?.regions ?? []).map((r) => (
                  <option key={r.code} value={`sub:${r.code}`}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>

        {canEdit && !editing && (
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              setEditing({
                id: null,
                onDate: `${year}-01-01`,
                name: "",
                kind: "non_working",
                locationId: locationId ?? "",
              })
            }
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("holidays.days.add")}
          </Button>
        )}
        {editing && (
          <DayForm draft={editing} locations={locations} onDone={() => setEditing(null)} />
        )}

        {catalog.isPending ? (
          <div className="h-40 animate-pulse rounded-2xl bg-muted/50" />
        ) : catalog.isError || !data ? (
          <p role="alert" className="text-sm text-destructive">
            {t(`people.errors.${peopleErrorCode(catalog.error)}`)}
          </p>
        ) : (
          <>
            {countryWithoutData ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                {t("holidays.countryWithoutData", {
                  country: countryName(data.region.countryCode),
                })}
              </p>
            ) : (
              data.missing && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                  {t("holidays.yearMissing", { year })}
                </p>
              )
            )}
            {data.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("holidays.empty")}</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {data.rows.map((row) => (
                  <li
                    key={`${row.scope}-${row.id}`}
                    className={cn(
                      "flex flex-col gap-2 p-3 sm:flex-row sm:items-center",
                      !row.applies && "opacity-70",
                    )}
                  >
                    <span className="w-28 shrink-0 text-sm font-medium tabular-nums">
                      {fmt.format(new Date(`${row.date}T12:00:00Z`))}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{row.name}</span>
                      <ScopeBadges row={row} locations={locations} />
                    </span>
                    {(row.scope === "national" || row.scope === "subdivision") &&
                      row.kind === "nonWorking" && <OverrideSelect row={row} canEdit={canEdit} />}
                    {row.scope === "company" && canEdit && (
                      <span className="flex gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`${t("holidays.days.edit")} · ${row.name}`}
                          onClick={() =>
                            setEditing({
                              id: row.id,
                              onDate: row.date,
                              name: row.name,
                              kind: row.kind === "nonWorking" ? "non_working" : "holiday",
                              locationId: row.locationId ?? "",
                            })
                          }
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`${t("holidays.days.delete")} · ${row.name}`}
                          disabled={deleteDay.isPending}
                          onClick={() =>
                            deleteDay.mutate(row.id, {
                              onSuccess: () => toast.success(t("holidays.days.deleted")),
                              onError,
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <div>
          <h4 className="text-base font-semibold">{t("holidays.regions.title")}</h4>
          <p className="text-xs text-muted-foreground">{t("holidays.regions.help")}</p>
        </div>
        <MissingRegionCount locations={locations} />
        {locationsQ.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {t(`people.errors.${peopleErrorCode(locationsQ.error)}`)}
          </p>
        ) : locations.filter((l) => !l.archived).length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("holidays.regions.empty")}</p>
        ) : (
          <ul className="space-y-1.5">
            {locations
              .filter((l) => !l.archived)
              .map((l) => (
                <li
                  key={l.id}
                  className="flex flex-col gap-2 rounded-lg border px-3 py-2 sm:flex-row sm:items-center"
                >
                  <span className="flex-1 truncate text-sm font-medium">{locationLabel(l)}</span>
                  <LocationRegionSelect location={l} canEdit={canEditRegion} />
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
