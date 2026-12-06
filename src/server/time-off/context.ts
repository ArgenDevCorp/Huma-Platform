/**
 * Time-off context (B17 T6): who has which days off and which agreement, for many people at
 * once. `buildTimeOffContext` is pure (rows in, helpers out) so B14's portal can feed it the rows
 * of `vacation_balance_inputs`; `loadTimeOffContext` reads the rows with the user's token (RLS)
 * for HR screens, B18 and the ICS feed of B8.
 *
 * Subrequests: one read per table (roster, locations, settings, catalog, company days,
 * exceptions, agreements, defaults, assignments, agreement days) plus roster pages of 1,000
 * rows: 10 + ceil(people / 1000) for a full company (docs/B17-DESIGN.md §8).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { applicableDaysOff, dayNumber, resolveRegion, type DaySet } from "@/lib/holidays/day-set";
import type { DayOff, HolidayEntry, Region, TimeOffSettings } from "@/lib/holidays/types";
import { resolveAgreement, type ResolvedAgreement } from "@/lib/labor-agreements/resolve";
import type {
  AgreementAssignment,
  AgreementDefault,
  LaborAgreement,
} from "@/lib/labor-agreements/types";
import type { ContractType, RosterRow } from "@/lib/people/types";
import { failDb } from "../people/context";
import { fetchAllPages, fetchAllRoster } from "../people/roster";

export type TimeOffEmployee = {
  id: string;
  departmentId: string | null;
  locationId: string | null;
  hireDate: string;
  exitDate: string | null;
  contractType: ContractType | null;
};

export type TimeOffLocation = {
  id: string;
  countryCode: string | null;
  subdivisionCode: string | null;
};

export type TimeOffRows = {
  settings: TimeOffSettings;
  employees: readonly TimeOffEmployee[];
  locations: readonly TimeOffLocation[];
  /** Catalog entries (with the company's exceptions in `observed`), company and agreement days. */
  entries: readonly HolidayEntry[];
  agreements: readonly LaborAgreement[];
  defaults: readonly AgreementDefault[];
  assignments: readonly AgreementAssignment[];
};

export type PersonDaysOff = { byDate: Map<string, DayOff>; set: DaySet };

export type TimeOffContext = {
  settings: TimeOffSettings;
  employee(id: string): TimeOffEmployee | undefined;
  regionFor(employeeId: string): Region;
  /** Days off of a person; each date uses the agreement in force on that date (decision 13). */
  daysOffFor(employeeId: string): PersonDaysOff;
  /** Agreement on a date (the cutoff of a period: Dec 31 or the exit date). */
  agreementFor(employeeId: string, on: string): ResolvedAgreement;
  /** Years in [from, to] without any catalog row for the person's country (decision 2). */
  missingCatalog(employeeId: string, from: string, to: string): number[];
};

export const DEFAULT_SETTINGS: TimeOffSettings = {
  defaultCountryCode: "AR",
  defaultSubdivisionCode: null,
  observeNonWorking: true,
  ledgerStartYear: 2026,
};

export function buildTimeOffContext(rows: TimeOffRows): TimeOffContext {
  const employees = new Map(rows.employees.map((e) => [e.id, e]));
  const locations = new Map(rows.locations.map((l) => [l.id, l]));
  const agreements = new Map(rows.agreements.map((a) => [a.id, a]));
  const assignmentsByEmployee = new Map<string, AgreementAssignment[]>();
  for (const a of rows.assignments) {
    const list = assignmentsByEmployee.get(a.employeeId);
    if (list) list.push(a);
    else assignmentsByEmployee.set(a.employeeId, [a]);
  }
  const catalogYears = new Map<string, Set<number>>();
  for (const e of rows.entries) {
    if ((e.scope === "national" || e.scope === "subdivision") && e.countryCode) {
      const set = catalogYears.get(e.countryCode) ?? new Set<number>();
      set.add(Number(e.date.slice(0, 4)));
      catalogYears.set(e.countryCode, set);
    }
  }
  const cache = new Map<string, PersonDaysOff>();

  const regionFor = (employeeId: string): Region => {
    const emp = employees.get(employeeId);
    const loc = emp?.locationId ? locations.get(emp.locationId) : undefined;
    return resolveRegion({ location: loc ?? null, settings: rows.settings });
  };

  const agreementFor = (employeeId: string, on: string): ResolvedAgreement => {
    const emp = employees.get(employeeId);
    return resolveAgreement({
      employee: {
        id: employeeId,
        departmentId: emp?.departmentId ?? null,
        locationId: emp?.locationId ?? null,
      },
      on,
      assignments: assignmentsByEmployee.get(employeeId) ?? [],
      defaults: rows.defaults,
      agreements,
    });
  };

  const daysOffFor = (employeeId: string): PersonDaysOff => {
    const emp = employees.get(employeeId);
    const region = regionFor(employeeId);
    const own = assignmentsByEmployee.get(employeeId) ?? [];
    // People with the same region, location, default and assignments share the same set.
    const key = [
      region.countryCode,
      region.subdivisionCode,
      emp?.locationId ?? "",
      emp?.departmentId ?? "",
      own.map((a) => `${a.effectiveFrom}:${a.agreementId}`).join(","),
    ].join("|");
    const hit = cache.get(key);
    if (hit) return hit;
    const byDate = new Map<string, DayOff>();
    for (const entry of rows.entries) {
      const agreement = agreementFor(employeeId, entry.date).agreement;
      const one = applicableDaysOff({
        entries: [entry],
        region,
        locationId: emp?.locationId ?? null,
        agreementId: agreement?.id ?? null,
        observeNonWorking: rows.settings.observeNonWorking,
        agreementNonWorkingDaysOff: agreement?.rules.nonWorkingDaysOff ?? null,
      }).get(entry.date);
      if (!one) continue;
      const prev = byDate.get(entry.date);
      if (!prev) byDate.set(entry.date, one);
      else {
        prev.names.push(...one.names);
        if (one.kind === "holiday") prev.kind = "holiday";
      }
    }
    const set = new Set<number>();
    for (const d of byDate.keys()) set.add(dayNumber(d));
    const out = { byDate, set };
    cache.set(key, out);
    return out;
  };

  const missingCatalog = (employeeId: string, from: string, to: string): number[] => {
    const years = catalogYears.get(regionFor(employeeId).countryCode);
    const out: number[] = [];
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
      if (!years?.has(y)) out.push(y);
    }
    return out;
  };

  return {
    settings: rows.settings,
    employee: (id) => employees.get(id),
    regionFor,
    daysOffFor,
    agreementFor,
    missingCatalog,
  };
}

// ---------------------------------------------------------------------------
// Row mapping and loader
// ---------------------------------------------------------------------------
type Raw = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function toSettings(r: Raw | null | undefined): TimeOffSettings {
  if (!r) return DEFAULT_SETTINGS;
  return {
    defaultCountryCode: String(r.default_country_code ?? "AR"),
    defaultSubdivisionCode: str(r.default_subdivision_code),
    observeNonWorking: r.observe_non_working !== false,
    ledgerStartYear: Number(r.ledger_start_year ?? DEFAULT_SETTINGS.ledgerStartYear),
  };
}

export function toAgreement(r: Raw): LaborAgreement {
  return {
    id: String(r.id),
    kind: (r.kind as LaborAgreement["kind"]) ?? "company",
    name: String(r.name ?? ""),
    code: str(r.code),
    templateKey: str(r.template_key),
    countryCode: String(r.country_code ?? "AR"),
    notes: str(r.notes),
    version: Number(r.version ?? 1),
    archivedAt: str(r.archived_at),
    rules: {
      tiers: Array.isArray(r.tiers) ? (r.tiers as LaborAgreement["rules"]["tiers"]) : [],
      seniorityCutoff: String(r.seniority_cutoff ?? "12-31"),
      proportionalDivisor:
        r.proportional_divisor === null || r.proportional_divisor === undefined
          ? null
          : Number(r.proportional_divisor),
      startRule: r.start_rule === "any" ? "any" : "monday",
      noticeDays: Number(r.notice_days ?? 30),
      windowStart: String(r.window_start ?? "10-01"),
      windowEnd: String(r.window_end ?? "04-30"),
      minFractionDays: Number(r.min_fraction_days ?? 7),
      expires: r.expires !== false,
      expiryMonthDay: String(r.expiry_month_day ?? "05-31"),
      carryoverMaxRatio: Number(r.carryover_max_ratio ?? 0.3333),
      businessWeekdays: Array.isArray(r.business_weekdays)
        ? (r.business_weekdays as unknown[]).map(Number)
        : [1, 2, 3, 4, 5],
      nonWorkingDaysOff:
        r.non_working_days_off === null || r.non_working_days_off === undefined
          ? null
          : r.non_working_days_off === true,
    },
  };
}

export const AGREEMENT_COLUMNS =
  "id, kind, name, code, template_key, country_code, tiers, seniority_cutoff, proportional_divisor, " +
  "start_rule, notice_days, window_start, window_end, min_fraction_days, expires, expiry_month_day, " +
  "carryover_max_ratio, business_weekdays, non_working_days_off, notes, version, archived_at";

const kindOf = (v: unknown): "nonWorking" | "holiday" =>
  v === "non_working" ? "nonWorking" : "holiday";

export function catalogEntry(
  r: Raw,
  observed: boolean | null,
  lang: "es" | "en" = "es",
): HolidayEntry {
  return {
    id: String(r.id),
    scope: r.subdivision_code ? "subdivision" : "national",
    date: String(r.on_date),
    name: String((lang === "en" ? r.name_en : r.name_es) ?? r.name_es ?? ""),
    kind: kindOf(r.kind),
    category: (r.category as HolidayEntry["category"]) ?? null,
    countryCode: String(r.country_code),
    subdivisionCode: str(r.subdivision_code),
    locationId: null,
    agreementId: null,
    originalDate: str(r.original_date),
    status: r.status === "provisional" ? "provisional" : "confirmed",
    observed,
  };
}

export function companyEntry(r: Raw): HolidayEntry {
  return {
    id: String(r.id),
    scope: "company",
    date: String(r.on_date),
    name: String(r.name ?? ""),
    kind: kindOf(r.kind),
    category: null,
    countryCode: null,
    subdivisionCode: null,
    locationId: str(r.location_id),
    agreementId: null,
    originalDate: null,
    status: "confirmed",
    observed: null,
  };
}

export function agreementDayEntry(r: Raw): HolidayEntry {
  return {
    ...companyEntry(r),
    scope: "agreement",
    locationId: null,
    agreementId: str(r.agreement_id),
  };
}

export type LoadedTimeOff = TimeOffContext & { rows: TimeOffRows };

/**
 * Reads everything with the user's token. Tables the caller cannot read (agreements without
 * absences/payroll/records view) come back empty under RLS: the context then falls back to no
 * agreement, which is fine for calendars.
 */
export async function loadTimeOffContext(
  ctx: { db: SupabaseClient; orgId: string },
  input: {
    employeeIds?: readonly string[];
    from: string;
    to: string;
    lang?: "es" | "en";
    /** Roster already read by the caller (saves its pages of subrequests). */
    roster?: readonly RosterRow[];
  },
): Promise<LoadedTimeOff> {
  const { db, orgId } = ctx;
  const one = <T>(p: PromiseLike<{ data: T | null; error: unknown }>, where: string) =>
    Promise.resolve(p).then(({ data, error }) => {
      if (error) failDb(error as never, where);
      return data;
    });
  const [
    roster,
    locs,
    settings,
    agreements,
    defaults,
    assignments,
    orgDays,
    agreementDays,
    overrides,
  ] = await Promise.all([
    input.roster ? Promise.resolve(input.roster) : fetchAllRoster(db, orgId),
    one(
      db
        .from("locations")
        .select("id, country_code, subdivision_code")
        .eq("organization_id", orgId)
        .limit(2000)
        .returns<Raw[]>(),
      "locations",
    ),
    one(
      db.from("org_time_off_settings").select("*").eq("organization_id", orgId).maybeSingle<Raw>(),
      "org_time_off_settings",
    ),
    one(
      db
        .from("labor_agreements")
        .select(AGREEMENT_COLUMNS)
        .eq("organization_id", orgId)
        .limit(200)
        .returns<Raw[]>(),
      "labor_agreements",
    ),
    one(
      db
        .from("labor_agreement_defaults")
        .select("scope, location_id, department_id, agreement_id")
        .eq("organization_id", orgId)
        .limit(5000)
        .returns<Raw[]>(),
      "labor_agreement_defaults",
    ),
    fetchAllPages<Raw>((f, t) => {
      let q = db
        .from("employee_labor_agreements")
        .select("id, employee_id, agreement_id, effective_from, category")
        .eq("organization_id", orgId);
      if (input.employeeIds) q = q.in("employee_id", [...input.employeeIds]);
      return q.order("id").range(f, t).returns<Raw[]>();
    }),
    fetchAllPages<Raw>((f, t) =>
      db
        .from("org_holidays")
        .select("id, on_date, name, kind, location_id")
        .eq("organization_id", orgId)
        .gte("on_date", input.from)
        .lte("on_date", input.to)
        .order("id")
        .range(f, t)
        .returns<Raw[]>(),
    ),
    fetchAllPages<Raw>((f, t) =>
      db
        .from("labor_agreement_days")
        .select("id, agreement_id, on_date, name, kind")
        .eq("organization_id", orgId)
        .gte("on_date", input.from)
        .lte("on_date", input.to)
        .order("id")
        .range(f, t)
        .returns<Raw[]>(),
    ),
    one(
      db
        .from("org_holiday_overrides")
        .select("holiday_id, observed")
        .eq("organization_id", orgId)
        .limit(5000)
        .returns<Raw[]>(),
      "org_holiday_overrides",
    ),
  ]);
  const s = toSettings(settings);
  const locations: TimeOffLocation[] = (locs ?? []).map((l) => ({
    id: String(l.id),
    countryCode: str(l.country_code),
    subdivisionCode: str(l.subdivision_code),
  }));
  const countries = new Set<string>([s.defaultCountryCode]);
  for (const l of locations) if (l.countryCode) countries.add(l.countryCode);
  const catalog = await one(
    db
      .from("holidays")
      .select(
        "id, country_code, subdivision_code, on_date, kind, category, name_es, name_en, original_date, status",
      )
      .in("country_code", [...countries])
      .gte("on_date", input.from)
      .lte("on_date", input.to)
      .order("on_date")
      .limit(5000)
      .returns<Raw[]>(),
    "holidays",
  );
  const overrideById = new Map(
    (overrides ?? []).map((o) => [String(o.holiday_id), o.observed === true]),
  );
  const wanted = input.employeeIds ? new Set(input.employeeIds) : null;
  const rows: TimeOffRows = {
    settings: s,
    employees: roster
      .filter((r) => !wanted || wanted.has(r.id))
      .map((r) => ({
        id: r.id,
        departmentId: r.departmentId,
        locationId: r.locationId,
        hireDate: r.hireDate,
        exitDate: r.exitDate,
        contractType: r.contractType,
      })),
    locations,
    entries: [
      ...(catalog ?? []).map((r) =>
        catalogEntry(r, overrideById.get(String(r.id)) ?? null, input.lang),
      ),
      ...orgDays.map(companyEntry),
      ...agreementDays.map(agreementDayEntry),
    ],
    agreements: (agreements ?? []).map(toAgreement),
    defaults: (defaults ?? []).map((d) => ({
      scope: d.scope as AgreementDefault["scope"],
      locationId: str(d.location_id),
      departmentId: str(d.department_id),
      agreementId: String(d.agreement_id),
    })),
    assignments: assignments.map((a) => ({
      id: String(a.id),
      employeeId: String(a.employee_id),
      agreementId: str(a.agreement_id),
      effectiveFrom: String(a.effective_from),
      category: str(a.category),
    })),
  };
  return { ...buildTimeOffContext(rows), rows };
}
