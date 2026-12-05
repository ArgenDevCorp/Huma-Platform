/** Company events of the Calendar (table `company_events`). */
export const COMPANY_EVENT_KINDS = [
  "company",
  "birthday",
  "anniversary",
  "firstMonth",
  "hire",
  "exit",
] as const;
export type CompanyEventKind = (typeof COMPANY_EVENT_KINDS)[number];

export const COMPANY_EVENT_VISIBILITIES = ["organization", "editors"] as const;
export type CompanyEventVisibility = (typeof COMPANY_EVENT_VISIBILITIES)[number];

export type CompanyEvent = {
  id: string;
  title: string;
  description: string | null;
  kind: CompanyEventKind;
  startsOn: string; // YYYY-MM-DD
  endsOn: string | null; // YYYY-MM-DD, null for single-day events
  allDay: boolean;
  location: string | null;
  audience: string | null;
  visibility: CompanyEventVisibility;
};

/** Database enum value of a kind (`firstMonth` is `first_month` in SQL). */
export const kindToDb = (kind: CompanyEventKind) => (kind === "firstMonth" ? "first_month" : kind);
export const kindFromDb = (kind: string): CompanyEventKind =>
  kind === "first_month"
    ? "firstMonth"
    : (COMPANY_EVENT_KINDS as readonly string[]).includes(kind)
      ? (kind as CompanyEventKind)
      : "company";

/** Most events a browser may import at once (same cap as `import_company_events`). */
export const MAX_IMPORT = 500;
