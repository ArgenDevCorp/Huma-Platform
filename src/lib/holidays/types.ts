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
