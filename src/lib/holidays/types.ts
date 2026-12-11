/**
 * Holidays and non-working days (docs/plan/B17-feriados-convenios.md, decisions 1 to 10).
 * Pure types shared by the engine (day-set.ts), the server and the UI.
 */

/** `holiday` = mandatory rest (LCT art. 166); `nonWorking` = optional for private employers (art. 167). */
export type HolidayKind = "holiday" | "nonWorking";

export type HolidayCategory =
  | "fixed"
  | "movable"
  | "tourist"
  | "religious"
  | "provincial"
  | "extraordinary";

/** Where a day off comes from. */
export type HolidayScope = "national" | "subdivision" | "company" | "agreement";

export type HolidayStatus = "provisional" | "confirmed";

/** One candidate day off, from any source. */
export type HolidayEntry = {
  id: string;
  scope: HolidayScope;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  name: string;
  kind: HolidayKind;
  category: HolidayCategory | null;
  /** Catalog entries: country of the entry. */
  countryCode: string | null;
  /** Catalog entries of a subdivision (e.g. `AR-X`). */
  subdivisionCode: string | null;
  /** Company days of one location (null = whole company). */
  locationId: string | null;
  /** Agreement days (scope `agreement`). */
  agreementId: string | null;
  /** Movable holidays: legal date before the move. */
  originalDate: string | null;
  status: HolidayStatus;
  /**
   * Catalog non-working days: the company's per-date exception (`org_holiday_overrides`), or
   * null when there is none. Ignored for holidays and company / agreement days.
   */
  observed: boolean | null;
};

/** A resolved day off for one region / location / agreement. */
export type DayOff = {
  date: string;
  /** `holiday` wins when the same date has both kinds. */
  kind: HolidayKind;
  names: string[];
};

export type Region = { countryCode: string; subdivisionCode: string | null };

/** Default region of the company (`org_time_off_settings`). */
export type TimeOffSettings = {
  defaultCountryCode: string;
  defaultSubdivisionCode: string | null;
  observeNonWorking: boolean;
  ledgerStartYear: number;
};

// ---------------------------------------------------------------------------
// Server responses (B17 T6)
// ---------------------------------------------------------------------------
export type HolidayRegionRow = { code: string; countryCode: string; name: string };

export type LocationRegionRow = {
  id: string;
  country: string;
  city: string;
  countryCode: string | null;
  subdivisionCode: string | null;
  archived: boolean;
};

/** One row of the catalog screen (Ajustes → Feriados) for a year and a region. */
export type CatalogRow = HolidayEntry & {
  /** Whether the day is off for the selected region / location with the current settings. */
  applies: boolean;
  /** Catalog non-working days: the company exception, if any. */
  override: boolean | null;
  /** Company days: an entry of the catalog has the same date (it can be deleted). */
  duplicatesCatalog: boolean;
};

export type HolidayCatalog = {
  year: number;
  region: Region;
  settings: TimeOffSettings;
  /** No catalog row for the country and year. */
  missing: boolean;
  rows: CatalogRow[];
};

/** Calendar / Inicio item: a day off and where it applies. */
export type CalendarHoliday = {
  date: string;
  name: string;
  kind: HolidayKind;
  scope: HolidayScope;
  status: HolidayStatus;
  /** Locations where it applies; null = everyone (national or whole-company days). */
  locationIds: string[] | null;
  /** Applies to people without a location (company default region). */
  appliesWithoutLocation: boolean;
  /**
   * ISO 3166-1 alpha-2 country of the day (catalog entry, the location's country for company
   * days, the company default for agreement days). Null when unknown.
   */
  countryCode: string | null;
};
