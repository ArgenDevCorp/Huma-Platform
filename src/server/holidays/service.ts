/**
 * Holidays and non-working days (B17 T6). Reads use the user's client (RLS: the catalog is
 * readable by any authenticated user, company days and exceptions by any active member,
 * locations by people readers). Writes are security definer RPCs that check the permission
 * again and write audit_log in the same transaction.
 */
import type { z } from "zod";
import { applicableDaysOff, resolveRegion } from "@/lib/holidays/day-set";
import type {
  CalendarHoliday,
  CatalogRow,
  HolidayCatalog,
  HolidayEntry,
  HolidayRegionRow,
  LocationRegionRow,
  Region,
  TimeOffSettings,
} from "@/lib/holidays/types";
import type {
  calendarHolidaysInput,
  catalogInput,
  holidayOverrideInput,
  locationRegionInput,
  orgHolidayInput,
  timeOffSettingsInput,
} from "@/lib/holidays/schemas";
import { failDb, type PeopleContext } from "../people/context";
import { fetchAllPages } from "../people/roster";
import { agreementDayEntry, catalogEntry, companyEntry, toSettings } from "../time-off/context";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type Raw = Record<string, unknown>;
type Lang = "es" | "en";

const CATALOG_COLUMNS =
  "id, country_code, subdivision_code, on_date, kind, category, name_es, name_en, original_date, status";

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data as T;
}

async function read<T>(
  p: PromiseLike<{ data: T | null; error: unknown }>,
  where: string,
): Promise<T | null> {
  const { data, error } = await p;
  if (error) failDb(error as never, where);
  return data;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export async function listHolidayRegions(ctx: Ctx): Promise<{ regions: HolidayRegionRow[] }> {
  const data = await read(
    ctx.db
      .from("holiday_regions")
      .select("subdivision_code, country_code, name, sort_order")
      .order("country_code")
      .order("sort_order")
      .limit(500)
      .returns<Raw[]>(),
    "holiday_regions",
  );
  return {
    regions: (data ?? []).map((r) => ({
      code: String(r.subdivision_code),
      countryCode: String(r.country_code),
      name: String(r.name ?? ""),
    })),
  };
}

export async function getTimeOffSettings(ctx: Ctx): Promise<TimeOffSettings> {
  const data = await read(
    ctx.db
      .from("org_time_off_settings")
      .select("*")
      .eq("organization_id", ctx.orgId)
      .maybeSingle<Raw>(),
    "org_time_off_settings",
  );
  return toSettings(data);
}

export async function listLocationRegions(ctx: Ctx): Promise<{ locations: LocationRegionRow[] }> {
  const data = await read(
    ctx.db
      .from("locations")
      .select("id, country, city, country_code, subdivision_code, archived_at")
      .eq("organization_id", ctx.orgId)
      .order("country")
      .order("city")
      .limit(2000)
      .returns<Raw[]>(),
    "locations",
  );
  return {
    locations: (data ?? []).map((l) => ({
      id: String(l.id),
      country: String(l.country ?? ""),
      city: String(l.city ?? ""),
      countryCode: str(l.country_code),
      subdivisionCode: str(l.subdivision_code),
      archived: l.archived_at !== null && l.archived_at !== undefined,
    })),
  };
}

async function readEntries(
  ctx: Ctx,
  input: { from: string; to: string; countries: readonly string[]; lang: Lang },
): Promise<{ entries: HolidayEntry[]; catalogCount: number }> {
  const [catalog, orgDays, overrides] = await Promise.all([
    read(
      ctx.db
        .from("holidays")
        .select(CATALOG_COLUMNS)
        .in("country_code", [...input.countries])
        .gte("on_date", input.from)
        .lte("on_date", input.to)
        .order("on_date")
        .limit(5000)
        .returns<Raw[]>(),
      "holidays",
    ),
    fetchAllPages<Raw>((f, t) =>
      ctx.db
        .from("org_holidays")
        .select("id, on_date, name, kind, location_id")
        .eq("organization_id", ctx.orgId)
        .gte("on_date", input.from)
        .lte("on_date", input.to)
        .order("on_date")
        .order("id")
        .range(f, t)
        .returns<Raw[]>(),
    ),
    read(
      ctx.db
        .from("org_holiday_overrides")
        .select("holiday_id, observed")
        .eq("organization_id", ctx.orgId)
        .limit(5000)
        .returns<Raw[]>(),
      "org_holiday_overrides",
    ),
  ]);
  const overrideById = new Map(
    (overrides ?? []).map((o) => [String(o.holiday_id), o.observed === true]),
  );
  return {
    entries: [
      ...(catalog ?? []).map((r) =>
        catalogEntry(r, overrideById.get(String(r.id)) ?? null, input.lang),
      ),
      ...orgDays.map(companyEntry),
    ],
    catalogCount: (catalog ?? []).length,
  };
}

/**
 * Catalog screen (Ajustes → Feriados): every entry of the year for the selected region (a
 * location, a subdivision or the company default), with whether it is a day off there.
 */
export async function getHolidayCatalog(
  ctx: Ctx,
  input: z.output<typeof catalogInput>,
): Promise<HolidayCatalog> {
  const lang: Lang = input.lang ?? "es";
  const settings = await getTimeOffSettings(ctx);
  let region: Region;
  let locationId: string | null = null;
  if (input.locationId) {
    const loc = await read(
      ctx.db
        .from("locations")
        .select("id, country_code, subdivision_code")
        .eq("organization_id", ctx.orgId)
        .eq("id", input.locationId)
        .maybeSingle<Raw>(),
      "locations",
    );
    locationId = loc ? String(loc.id) : null;
    region = resolveRegion({
      location: loc
        ? { countryCode: str(loc.country_code), subdivisionCode: str(loc.subdivision_code) }
        : null,
      settings,
    });
  } else if (input.subdivisionCode) {
    region = {
      countryCode: input.subdivisionCode.slice(0, 2),
      subdivisionCode: input.subdivisionCode,
    };
  } else {
    region = resolveRegion({ location: null, settings });
  }
  const from = `${input.year}-01-01`;
  const to = `${input.year}-12-31`;
  const { entries, catalogCount } = await readEntries(ctx, {
    from,
    to,
    countries: [region.countryCode],
    lang,
  });
  const off = applicableDaysOff({
    entries,
    region,
    locationId,
    agreementId: null,
    observeNonWorking: settings.observeNonWorking,
  });
  const catalogDates = new Set(
    entries
      .filter(
        (e) =>
          (e.scope === "national" || e.scope === "subdivision") &&
          e.countryCode === region.countryCode &&
          (!e.subdivisionCode || e.subdivisionCode === region.subdivisionCode),
      )
      .map((e) => e.date),
  );
  const rows: CatalogRow[] = entries
    .filter((e) => {
      if (e.scope === "company") return !locationId || !e.locationId || e.locationId === locationId;
      return !e.subdivisionCode || e.subdivisionCode === region.subdivisionCode;
    })
    .map((e) => {
      const single = applicableDaysOff({
        entries: [e],
        region,
        locationId: e.scope === "company" ? (e.locationId ?? locationId) : locationId,
        agreementId: null,
        observeNonWorking: settings.observeNonWorking,
      });
      return {
        ...e,
        applies: single.has(e.date) && off.has(e.date),
        override: e.scope === "national" || e.scope === "subdivision" ? e.observed : null,
        duplicatesCatalog: e.scope === "company" && catalogDates.has(e.date),
      };
    })
    .sort((a, b) => (a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1));
  return { year: input.year, region, settings, missing: catalogCount === 0, rows };
}

/**
 * Calendar / Inicio source: days off of the company in a range and the locations where each one
 * applies (null = everyone). Agreement days are listed by name only (whoever has the agreement
 * is not revealed).
 */
export async function listCalendarHolidays(
  ctx: Ctx,
  input: z.output<typeof calendarHolidaysInput>,
): Promise<{ holidays: CalendarHoliday[] }> {
  const lang: Lang = input.lang ?? "es";
  const [settings, locs, agreementDays] = await Promise.all([
    getTimeOffSettings(ctx),
    read(
      ctx.db
        .from("locations")
        .select("id, country_code, subdivision_code, archived_at")
        .eq("organization_id", ctx.orgId)
        .limit(2000)
        .returns<Raw[]>(),
      "locations",
    ),
    fetchAllPages<Raw>((f, t) =>
      ctx.db
        .from("labor_agreement_days")
        .select("id, agreement_id, on_date, name, kind")
        .eq("organization_id", ctx.orgId)
        .gte("on_date", input.from)
        .lte("on_date", input.to)
        .order("on_date")
        .order("id")
        .range(f, t)
        .returns<Raw[]>(),
    ),
  ]);
  const locations = (locs ?? [])
    .filter((l) => !l.archived_at)
    .map((l) => ({
      id: String(l.id),
      region: resolveRegion({
        location: { countryCode: str(l.country_code), subdivisionCode: str(l.subdivision_code) },
        settings,
      }),
    }));
  const defaultRegion = resolveRegion({ location: null, settings });
  const countries = new Set([
    defaultRegion.countryCode,
    ...locations.map((l) => l.region.countryCode),
  ]);
  const { entries } = await readEntries(ctx, {
    from: input.from,
    to: input.to,
    countries: [...countries],
    lang,
  });
  return { holidays: calendarHolidays({ entries, settings, locations, agreementDays }) };
}

/** Two upper-case letters, or null (the calendar shows its flag). */
function normalizeCountry(code: string | null | undefined): string | null {
  const c = (code ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

/**
 * Country of a catalog / company day: the entry's country (or its subdivision's prefix), the
 * location's region for a company day of one location, otherwise the company default.
 */
function holidayCountry(
  e: HolidayEntry,
  locations: readonly { id: string; region: Region }[],
  defaultRegion: Region,
): string | null {
  const own = normalizeCountry(e.countryCode) ?? normalizeCountry(e.subdivisionCode?.slice(0, 2));
  if (own) return own;
  const loc = e.locationId ? locations.find((l) => l.id === e.locationId) : undefined;
  return normalizeCountry(loc?.region.countryCode ?? defaultRegion.countryCode);
}

/** Pure part of `listCalendarHolidays` (tested). */
export function calendarHolidays(input: {
  entries: readonly HolidayEntry[];
  settings: TimeOffSettings;
  locations: readonly { id: string; region: Region }[];
  agreementDays: readonly Raw[];
}): CalendarHoliday[] {
  const defaultRegion = resolveRegion({ location: null, settings: input.settings });
  const out: CalendarHoliday[] = [];
  for (const e of input.entries) {
    const appliesTo = (region: Region, locationId: string | null) =>
      applicableDaysOff({
        entries: [e],
        region,
        locationId,
        agreementId: null,
        observeNonWorking: input.settings.observeNonWorking,
      }).has(e.date);
    const withoutLocation = appliesTo(defaultRegion, null);
    const ids = input.locations.filter((l) => appliesTo(l.region, l.id)).map((l) => l.id);
    if (!withoutLocation && ids.length === 0) continue;
    const everyone = withoutLocation && ids.length === input.locations.length;
    out.push({
      date: e.date,
      name: e.name,
      kind: e.kind,
      scope: e.scope,
      status: e.status,
      locationIds: everyone ? null : ids,
      appliesWithoutLocation: withoutLocation,
      countryCode: holidayCountry(e, input.locations, defaultRegion),
    });
  }
  for (const r of input.agreementDays) {
    const e = agreementDayEntry(r);
    out.push({
      date: e.date,
      name: e.name,
      kind: e.kind,
      scope: "agreement",
      status: "confirmed",
      locationIds: null,
      appliesWithoutLocation: true,
      countryCode: normalizeCountry(defaultRegion.countryCode),
    });
  }
  // One row per (date, name, scope, country), merging locations: the same day may exist in several
  // agreements or in several subdivisions (e.g. 10/11/2026 in CABA and in Córdoba).
  const merged = new Map<string, CalendarHoliday>();
  for (const h of out) {
    const k = `${h.date}|${h.scope}|${h.name}|${h.countryCode ?? ""}`;
    const prev = merged.get(k);
    if (!prev) {
      merged.set(k, h);
      continue;
    }
    const withoutLocation = prev.appliesWithoutLocation || h.appliesWithoutLocation;
    const ids =
      prev.locationIds === null || h.locationIds === null
        ? null
        : [...new Set([...prev.locationIds, ...h.locationIds])];
    const everyone = ids === null || (withoutLocation && ids.length === input.locations.length);
    merged.set(k, {
      ...prev,
      locationIds: everyone ? null : ids,
      appliesWithoutLocation: withoutLocation,
    });
  }
  return [...merged.values()].sort((a, b) =>
    a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1,
  );
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
export async function saveTimeOffSettings(ctx: Ctx, patch: z.output<typeof timeOffSettingsInput>) {
  await rpc(ctx, "save_org_time_off_settings", { p_org: ctx.orgId, p_patch: patch, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function upsertOrgHoliday(ctx: Ctx, input: z.output<typeof orgHolidayInput>) {
  const id = await rpc<string>(ctx, "upsert_org_holiday", {
    p_org: ctx.orgId,
    p_id: input.id,
    p_holiday: input.holiday,
    p_ip: ctx.ip,
  });
  return { id: String(id) };
}

export async function deleteOrgHoliday(ctx: Ctx, id: string) {
  await rpc(ctx, "delete_org_holiday", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function setHolidayOverride(ctx: Ctx, input: z.output<typeof holidayOverrideInput>) {
  await rpc(ctx, "set_holiday_override", {
    p_org: ctx.orgId,
    p_holiday: input.holidayId,
    p_observed: input.observed,
    p_ip: ctx.ip,
  });
  return { ok: true as const };
}

export async function setLocationRegion(ctx: Ctx, input: z.output<typeof locationRegionInput>) {
  await rpc(ctx, "set_location_region", {
    p_org: ctx.orgId,
    p_location: input.locationId,
    p_country_code: input.countryCode,
    p_subdivision_code: input.subdivisionCode,
    p_ip: ctx.ip,
  });
  return { ok: true as const };
}
