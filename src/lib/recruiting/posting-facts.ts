/**
 * Facts of a public posting (P1.1), its optional salary (P1.5) and the optional contact fields of
 * the application form (P1.6). The closed lists mirror the checks of migration
 * 20270128000000_careers_p1_data.sql; validation here is a convenience, the RPCs decide.
 */

export const WORK_MODES = ["onsite", "hybrid", "remote"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

/** schema.org / Google JobPosting employment types, in the database's own words. */
export const EMPLOYMENT_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "internship",
  "temporary",
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const SENIORITIES = [
  "trainee",
  "junior",
  "semi_senior",
  "senior",
  "lead",
  "manager",
] as const;
export type Seniority = (typeof SENIORITIES)[number];

export const SALARY_PERIODS = ["hour", "month", "year"] as const;
export type SalaryPeriod = (typeof SALARY_PERIODS)[number];

/** Currencies offered by the editor (the database takes any ISO 4217 code). */
export const SALARY_CURRENCIES = ["ARS", "USD", "EUR", "BRL", "CLP", "UYU", "MXN"] as const;

/** Google's employmentType enum (contract is CONTRACTOR, internship is INTERN). */
const SCHEMA_EMPLOYMENT_TYPE: Record<EmploymentType, string> = {
  full_time: "FULL_TIME",
  part_time: "PART_TIME",
  contract: "CONTRACTOR",
  internship: "INTERN",
  temporary: "TEMPORARY",
};
export function schemaEmploymentType(type: EmploymentType): string {
  return SCHEMA_EMPLOYMENT_TYPE[type];
}

const SCHEMA_UNIT: Record<SalaryPeriod, string> = { hour: "HOUR", month: "MONTH", year: "YEAR" };
export function schemaSalaryUnit(period: SalaryPeriod): string {
  return SCHEMA_UNIT[period];
}

export function readEnum<T extends string>(list: readonly T[], raw: unknown): T | null {
  return typeof raw === "string" && (list as readonly string[]).includes(raw) ? (raw as T) : null;
}

export type PostingFactsSource = {
  department: string | null;
  location: string | null;
  work_mode: WorkMode | null;
  employment_type: EmploymentType | null;
  seniority: Seniority | null;
};

/** "Área · Ciudad, País · Modalidad" (P0.5 + P1.1); empty parts are left out. */
export function factsLine(job: PostingFactsSource, t: (key: string) => string): string {
  return [job.department, job.location, job.work_mode && t(`atsUi.facts.workMode.${job.work_mode}`)]
    .filter(Boolean)
    .join(" · ");
}

export type PublicSalary = {
  min: number;
  max: number | null;
  currency: string;
  period: SalaryPeriod;
};

/** "$ 900.000 – $ 1.200.000" in the posting's currency, without decimals when whole. */
export function formatSalaryRange(salary: PublicSalary, lang: string): string {
  const locale = lang === "en" ? "en-US" : "es-AR";
  const whole =
    Number.isInteger(salary.min) && (salary.max === null || Number.isInteger(salary.max));
  let format: Intl.NumberFormat;
  try {
    format = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: salary.currency,
      currencyDisplay: "code",
      maximumFractionDigits: whole ? 0 : 2,
      minimumFractionDigits: whole ? 0 : 2,
    });
  } catch {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  }
  return salary.max !== null && salary.max !== salary.min
    ? `${format.format(salary.min)} – ${format.format(salary.max)}`
    : format.format(salary.min);
}

// ---------------------------------------------------------------------------------------------
// P1.6 contact fields
// ---------------------------------------------------------------------------------------------

export const CONTACT_FIELDS = ["phone", "linkedin", "portfolio"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];
export type ContactMode = "optional" | "required";
/** Mode per field; a missing key is hidden. */
export type ContactFieldsConfig = Partial<Record<ContactField, ContactMode>>;

export function readContactFields(raw: unknown): ContactFieldsConfig {
  const config: ContactFieldsConfig = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return config;
  for (const field of CONTACT_FIELDS) {
    const mode = (raw as Record<string, unknown>)[field];
    if (mode === "optional" || mode === "required") config[field] = mode;
  }
  return config;
}

/**
 * Country calling codes offered next to the phone (a local list, no external lookup). `code` is
 * the ISO country, `dial` the prefix without "+". Argentina first.
 */
export const PHONE_PREFIXES = [
  { code: "AR", dial: "54" },
  { code: "UY", dial: "598" },
  { code: "CL", dial: "56" },
  { code: "PY", dial: "595" },
  { code: "BO", dial: "591" },
  { code: "BR", dial: "55" },
  { code: "PE", dial: "51" },
  { code: "CO", dial: "57" },
  { code: "EC", dial: "593" },
  { code: "VE", dial: "58" },
  { code: "MX", dial: "52" },
  { code: "ES", dial: "34" },
  { code: "US", dial: "1" },
  { code: "IT", dial: "39" },
  { code: "DE", dial: "49" },
  { code: "GB", dial: "44" },
] as const;
export type PhoneCountry = (typeof PHONE_PREFIXES)[number]["code"];
export const DEFAULT_PHONE_COUNTRY: PhoneCountry = "AR";

export function dialCode(country: string): string | undefined {
  return PHONE_PREFIXES.find((prefix) => prefix.code === country)?.dial;
}

/** "+54 1155550000" from a country and what the person typed (spaces, dashes, dots, brackets). */
export function composePhone(country: string, number: string): string | null {
  const dial = dialCode(country);
  const digits = number.replace(/[\s().-]/g, "");
  if (!dial || !/^\d{6,14}$/.test(digits) || dial.length + digits.length > 15) return null;
  return `+${dial} ${digits}`;
}

export const CONTACT_URL_MAX = 300;
const HOST_LABEL = "[a-z0-9]([a-z0-9-]*[a-z0-9])?";
const URL_TAIL = "([/?#][^\\s\\p{Cc}]*)?";
const PORTFOLIO_URL = new RegExp(
  `^https://${HOST_LABEL}(\\.${HOST_LABEL})*\\.[a-z]{2,63}(:\\d{1,5})?${URL_TAIL}$`,
  "iu",
);
const LINKEDIN_URL = new RegExp(
  `^https://(${HOST_LABEL}\\.)*linkedin\\.com(:443)?${URL_TAIL}$`,
  "iu",
);

/** Same rules as private.recruiting_contact_value_valid: https, a host name, no user info. */
export function isValidContactUrl(field: "linkedin" | "portfolio", value: string): boolean {
  if (value.length > CONTACT_URL_MAX) return false;
  return (field === "linkedin" ? LINKEDIN_URL : PORTFOLIO_URL).test(value);
}
