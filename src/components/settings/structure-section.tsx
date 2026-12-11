/**
 * "Estructura" (B9, decision 8 / T4): departments and locations with create, rename and
 * archive. Visible to whoever sees people; editing needs payroll:edit (enforced by the server).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import { useCatalog } from "@/lib/admin/hooks";
import { ReadOnlyNotice } from "@/components/settings/read-only-notice";
import { adminErrorCode, type CatalogDepartment, type CatalogLocation } from "@/lib/admin/types";
import type { LocationRegionRow } from "@/lib/holidays/types";
import {
  LocationRegionSelect,
  MissingRegionCount,
  useLocationRegionMap,
} from "./location-region-select";

type Catalog = ReturnType<typeof useCatalog>;

function useErrorToast() {
  const { t } = useT();
  return (err: unknown) => toast.error(t(`admin.apiErrors.${adminErrorCode(err)}`));
}

function ArchiveButton({
  archived,
  pending,
  onToggle,
}: {
  archived: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  const { t } = useT();
  const label = archived ? t("settings.structure.unarchive") : t("settings.structure.archive");
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={onToggle}
    >
      {archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
    </Button>
  );
}

function DepartmentRow({
  dept,
  canEdit,
  catalog,
}: {
  dept: CatalogDepartment;
  canEdit: boolean;
  catalog: Catalog;
}) {
  const { t } = useT();
  const onError = useErrorToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(dept.name);
  const save = () => {
    if (!name.trim() || name.trim() === dept.name) return setEditing(false);
    catalog.upsertDepartment.mutate(
      { id: dept.id, name: name.trim() },
      { onSuccess: () => setEditing(false), onError },
    );
  };
  const toggle = () =>
    catalog.setDepartmentArchived.mutate(
      { id: dept.id, archived: !dept.archived },
      {
        onSuccess: () =>
          toast.success(
            dept.archived
              ? t("settings.structure.unarchivedToast")
              : t("settings.structure.archivedToast"),
          ),
        onError,
      },
    );
  return (
    <li className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
      {editing ? (
        <form
          className="flex flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Input
            autoFocus
            maxLength={80}
            value={name}
            aria-label={t("settings.structure.departmentName")}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" size="sm" disabled={catalog.upsertDepartment.isPending}>
            {t("settings.structure.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setName(dept.name);
              setEditing(false);
            }}
          >
            {t("settings.structure.cancel")}
          </Button>
        </form>
      ) : (
        <>
          <span className="flex-1 truncate text-sm font-medium">{dept.name}</span>
          {dept.archived && (
            <Badge variant="secondary" className="text-[10px]">
              {t("settings.structure.archived")}
            </Badge>
          )}
          {canEdit && (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={t("settings.structure.rename")}
                title={t("settings.structure.rename")}
                onClick={() => setEditing(true)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <ArchiveButton
                archived={dept.archived}
                pending={catalog.setDepartmentArchived.isPending}
                onToggle={toggle}
              />
            </>
          )}
        </>
      )}
    </li>
  );
}

function LocationRow({
  loc,
  canEdit,
  canEditRegion,
  region,
  catalog,
}: {
  loc: CatalogLocation;
  canEdit: boolean;
  canEditRegion: boolean;
  region: LocationRegionRow | undefined;
  catalog: Catalog;
}) {
  const { t } = useT();
  const onError = useErrorToast();
  const [editing, setEditing] = useState(false);
  const [country, setCountry] = useState(loc.country);
  const [city, setCity] = useState(loc.city);
  const save = () => {
    if (!country.trim() || !city.trim()) return;
    if (country.trim() === loc.country && city.trim() === loc.city) return setEditing(false);
    catalog.upsertLocation.mutate(
      { id: loc.id, country: country.trim(), city: city.trim() },
      { onSuccess: () => setEditing(false), onError },
    );
  };
  const toggle = () =>
    catalog.setLocationArchived.mutate(
      { id: loc.id, archived: !loc.archived },
      {
        onSuccess: () =>
          toast.success(
            loc.archived
              ? t("settings.structure.unarchivedToast")
              : t("settings.structure.archivedToast"),
          ),
        onError,
      },
    );
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
      {editing ? (
        <form
          className="flex flex-1 flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Input
            autoFocus
            className="min-w-0 flex-1"
            maxLength={80}
            value={city}
            aria-label={t("settings.structure.city")}
            onChange={(e) => setCity(e.target.value)}
          />
          <Input
            className="min-w-0 flex-1"
            maxLength={80}
            value={country}
            aria-label={t("settings.structure.country")}
            onChange={(e) => setCountry(e.target.value)}
          />
          <Button type="submit" size="sm" disabled={catalog.upsertLocation.isPending}>
            {t("settings.structure.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setCountry(loc.country);
              setCity(loc.city);
              setEditing(false);
            }}
          >
            {t("settings.structure.cancel")}
          </Button>
        </form>
      ) : (
        <>
          <span className="flex-1 truncate text-sm font-medium">
            {loc.city}
            <span className="text-muted-foreground">, {loc.country}</span>
          </span>
          {loc.archived && (
            <Badge variant="secondary" className="text-[10px]">
              {t("settings.structure.archived")}
            </Badge>
          )}
          {canEdit && (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={t("settings.structure.rename")}
                title={t("settings.structure.rename")}
                onClick={() => setEditing(true)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <ArchiveButton
                archived={loc.archived}
                pending={catalog.setLocationArchived.isPending}
                onToggle={toggle}
              />
            </>
          )}
        </>
      )}
      {region && !editing && (
        <LocationRegionSelect
          location={region}
          canEdit={canEditRegion}
          className="w-full basis-full"
        />
      )}
    </li>
  );
}

function NewDepartment({ catalog }: { catalog: Catalog }) {
  const { t } = useT();
  const onError = useErrorToast();
  const [name, setName] = useState("");
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        catalog.upsertDepartment.mutate(
          { name: name.trim() },
          {
            onSuccess: () => {
              setName("");
              toast.success(t("settings.structure.created"));
            },
            onError,
          },
        );
      }}
    >
      <Input
        maxLength={80}
        value={name}
        placeholder={t("settings.structure.newDepartment")}
        aria-label={t("settings.structure.newDepartment")}
        onChange={(e) => setName(e.target.value)}
      />
      <Button
        type="submit"
        className="gap-1.5"
        disabled={!name.trim() || catalog.upsertDepartment.isPending}
      >
        <Plus className="h-4 w-4" /> {t("settings.structure.add")}
      </Button>
    </form>
  );
}

function NewLocation({ catalog }: { catalog: Catalog }) {
  const { t } = useT();
  const onError = useErrorToast();
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const valid = Boolean(city.trim() && country.trim());
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        catalog.upsertLocation.mutate(
          { city: city.trim(), country: country.trim() },
          {
            onSuccess: () => {
              setCity("");
              setCountry("");
              toast.success(t("settings.structure.created"));
            },
            onError,
          },
        );
      }}
    >
      <Input
        className="min-w-0 flex-1"
        maxLength={80}
        value={city}
        placeholder={t("settings.structure.city")}
        aria-label={t("settings.structure.city")}
        onChange={(e) => setCity(e.target.value)}
      />
      <Input
        className="min-w-0 flex-1"
        maxLength={80}
        value={country}
        placeholder={t("settings.structure.country")}
        aria-label={t("settings.structure.country")}
        onChange={(e) => setCountry(e.target.value)}
      />
      <Button
        type="submit"
        className="gap-1.5"
        disabled={!valid || catalog.upsertLocation.isPending}
      >
        <Plus className="h-4 w-4" /> {t("settings.structure.add")}
      </Button>
    </form>
  );
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

export function StructureSection({
  canEdit,
  canEditRegion = false,
}: {
  canEdit: boolean;
  /** B17: payroll:edit or absences:edit may set the province of a location. */
  canEditRegion?: boolean;
}) {
  const { t } = useT();
  const catalog = useCatalog();
  const regions = useLocationRegionMap();
  const [showArchived, setShowArchived] = useState(false);
  if (catalog.isPending) return <div className="h-40 animate-pulse rounded-2xl bg-muted/50" />;
  if (catalog.isError || !catalog.data)
    return <p className="text-sm text-destructive">{t("settings.structure.loadError")}</p>;
  const departments = catalog.data.departments
    .filter((d) => showArchived || !d.archived)
    .sort((a, b) => byName(a.name, b.name));
  const locations = catalog.data.locations
    .filter((l) => showArchived || !l.archived)
    .sort((a, b) => byName(`${a.city} ${a.country}`, `${b.city} ${b.country}`));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!canEdit ? <ReadOnlyNotice>{t("settings.structure.readOnly")}</ReadOnlyNotice> : <span />}
        <div className="flex items-center gap-2">
          <Switch id="show-archived" checked={showArchived} onCheckedChange={setShowArchived} />
          <Label htmlFor="show-archived" className="text-xs">
            {t("settings.structure.showArchived")}
          </Label>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="space-y-3 p-5">
          <h3 className="text-base font-semibold">{t("settings.structure.departments")}</h3>
          {canEdit && <NewDepartment catalog={catalog} />}
          {departments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("settings.structure.emptyDepartments")}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {departments.map((d) => (
                <DepartmentRow key={d.id} dept={d} canEdit={canEdit} catalog={catalog} />
              ))}
            </ul>
          )}
        </Card>
        <Card className="space-y-3 p-5">
          <h3 className="text-base font-semibold">{t("settings.structure.locations")}</h3>
          {canEdit && <NewLocation catalog={catalog} />}
          <MissingRegionCount locations={regions.rows} />
          {locations.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("settings.structure.emptyLocations")}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {locations.map((l) => (
                <LocationRow
                  key={l.id}
                  loc={l}
                  canEdit={canEdit}
                  canEditRegion={canEditRegion}
                  region={regions.byId.get(l.id)}
                  catalog={catalog}
                />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
