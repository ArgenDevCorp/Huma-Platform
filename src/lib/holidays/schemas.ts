import { z } from "zod";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const country = z.string().regex(/^[A-Z]{2}$/);
const subdivision = z.string().regex(/^[A-Z]{2}-[A-Z0-9]{1,3}$/);

const lang = z.enum(["es", "en"]).optional();

export const catalogInput = z.object({
  year: z.number().int().min(2000).max(2100),
  lang,
  locationId: uuid.nullable().optional(),
  subdivisionCode: subdivision.nullable().optional(),
});

export const calendarHolidaysInput = z
  .object({ from: isoDate, to: isoDate, lang })
  .refine((r) => r.to >= r.from, { message: "range" })
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 <= 400, {
    message: "range too long",
  });

export const timeOffSettingsInput = z
  .object({
    defaultCountryCode: country.optional(),
    defaultSubdivisionCode: subdivision.nullable().optional(),
    observeNonWorking: z.boolean().optional(),
    ledgerStartYear: z.number().int().min(2000).max(2100).optional(),
  })
  .strict();

export const orgHolidayInput = z.object({
  id: uuid.nullable(),
  holiday: z.object({
    onDate: isoDate,
    name: z.string().trim().min(1).max(120),
    kind: z.enum(["holiday", "non_working"]),
    locationId: uuid.nullable(),
  }),
});

export const idInput = z.object({ id: uuid });

export const holidayOverrideInput = z.object({ holidayId: uuid, observed: z.boolean().nullable() });

export const locationRegionInput = z.object({
  locationId: uuid,
  countryCode: country.nullable(),
  subdivisionCode: subdivision.nullable(),
});
