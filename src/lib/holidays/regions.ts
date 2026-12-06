/**
 * ISO 3166-2:AR (24 jurisdictions). Mirror of the seed in
 * supabase/migrations/20270104000000_holidays.sql (scripts/holidays.test.ts compares them).
 */
export type HolidayRegion = { code: string; countryCode: string; name: string };

export const AR_REGIONS: readonly HolidayRegion[] = [
  { code: "AR-C", countryCode: "AR", name: "Ciudad Autónoma de Buenos Aires" },
  { code: "AR-B", countryCode: "AR", name: "Buenos Aires" },
  { code: "AR-K", countryCode: "AR", name: "Catamarca" },
  { code: "AR-H", countryCode: "AR", name: "Chaco" },
  { code: "AR-U", countryCode: "AR", name: "Chubut" },
  { code: "AR-X", countryCode: "AR", name: "Córdoba" },
  { code: "AR-W", countryCode: "AR", name: "Corrientes" },
  { code: "AR-E", countryCode: "AR", name: "Entre Ríos" },
  { code: "AR-P", countryCode: "AR", name: "Formosa" },
  { code: "AR-Y", countryCode: "AR", name: "Jujuy" },
  { code: "AR-L", countryCode: "AR", name: "La Pampa" },
  { code: "AR-F", countryCode: "AR", name: "La Rioja" },
  { code: "AR-M", countryCode: "AR", name: "Mendoza" },
  { code: "AR-N", countryCode: "AR", name: "Misiones" },
  { code: "AR-Q", countryCode: "AR", name: "Neuquén" },
  { code: "AR-R", countryCode: "AR", name: "Río Negro" },
  { code: "AR-A", countryCode: "AR", name: "Salta" },
  { code: "AR-J", countryCode: "AR", name: "San Juan" },
  { code: "AR-D", countryCode: "AR", name: "San Luis" },
  { code: "AR-Z", countryCode: "AR", name: "Santa Cruz" },
  { code: "AR-S", countryCode: "AR", name: "Santa Fe" },
  { code: "AR-G", countryCode: "AR", name: "Santiago del Estero" },
  { code: "AR-V", countryCode: "AR", name: "Tierra del Fuego" },
  { code: "AR-T", countryCode: "AR", name: "Tucumán" },
];

/** Countries with a holiday catalog in v1. */
export const CATALOG_COUNTRIES: readonly string[] = ["AR"];
