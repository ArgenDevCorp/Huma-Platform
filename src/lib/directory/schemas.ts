/** Inputs of the directory, calendar and news server functions. */
import { z } from "zod";
import { POST_BODY_MAX, POST_TITLE_MAX } from "@/lib/news/types";
import { DIRECTORY_FIELDS } from "./types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const whatsapp = z
  .string()
  .trim()
  .max(24)
  .regex(/^(\+?[0-9][0-9 ()-]{5,23})?$/)
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const calendarInput = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to, { message: "range" });

export const profilePatchInput = z
  .object({
    whatsapp: whatsapp.optional(),
    showBirthday: z.boolean().optional(),
    showNationality: z.boolean().optional(),
    showLanguages: z.boolean().optional(),
    showWhatsapp: z.boolean().optional(),
  })
  .strict();

export const directorySettingsInput = z
  .object({
    visibleFields: z.array(z.enum(DIRECTORY_FIELDS)).max(DIRECTORY_FIELDS.length).optional(),
    showAbsences: z.boolean().optional(),
  })
  .strict();

export const employeeIdInput = z.object({ employeeId: z.guid() });
export const contactInput = z.object({ employeeId: z.guid(), whatsapp });

export const postInput = z.object({
  id: z.guid().nullable(),
  title: z
    .string()
    .trim()
    .min(1)
    .max(POST_TITLE_MAX)
    .regex(/^[^\r\n]*$/),
  body: z
    .string()
    .max(POST_BODY_MAX)
    .refine((v) => v.trim().length > 0),
  pinned: z.boolean().optional(),
});
export const postIdInput = z.object({ id: z.guid() });
export const publishInput = z.object({ id: z.guid(), published: z.boolean() });
