import { z } from "zod";
import { COMPANY_EVENT_KINDS, COMPANY_EVENT_VISIBILITIES, MAX_IMPORT } from "./types";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T12:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  });
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const companyEventInput = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: optionalText(2000),
    kind: z.enum(COMPANY_EVENT_KINDS).default("company"),
    startsOn: isoDate,
    endsOn: isoDate.nullish().transform((v) => v ?? null),
    allDay: z.boolean().default(true),
    location: optionalText(200),
    audience: optionalText(120),
    visibility: z.enum(COMPANY_EVENT_VISIBILITIES).default("organization"),
  })
  .refine((e) => !e.endsOn || e.endsOn >= e.startsOn, { path: ["endsOn"] });
export type CompanyEventInput = z.input<typeof companyEventInput>;

export const createCompanyEventInput = z.object({ event: companyEventInput });
export const updateCompanyEventInput = z.object({
  id: z.string().uuid(),
  event: companyEventInput,
});
export const deleteCompanyEventInput = z.object({ id: z.string().uuid() });
export const importCompanyEventsInput = z.object({
  events: z.array(companyEventInput).min(1).max(MAX_IMPORT),
});
