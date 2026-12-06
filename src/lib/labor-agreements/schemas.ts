/**
 * zod schemas of agreement rules (mirror of private.valid_vacation_tiers, valid_month_day and
 * valid_weekdays in 20270104001000_labor_agreements.sql) and of the server function inputs.
 */
import { z } from "zod";

const NON_LEAP_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const monthDaySchema = z
  .string()
  .regex(/^\d{2}-\d{2}$/)
  .refine((s) => {
    const m = Number(s.slice(0, 2));
    const d = Number(s.slice(3, 5));
    return m >= 1 && m <= 12 && d >= 1 && d <= NON_LEAP_DAYS[m - 1];
  }, "invalid month-day");

export const tierSchema = z
  .object({
    minYears: z.number().int().min(0).max(60),
    days: z
      .number()
      .min(0.5)
      .max(60)
      .refine((d) => Number.isInteger(d * 2), "multiple of 0.5"),
    unit: z.enum(["calendar", "business"]),
  })
  .strict();

export const tiersSchema = z
  .array(tierSchema)
  .min(1)
  .max(10)
  .refine((t) => t[0]?.minYears === 0, "first tier starts at 0")
  .refine((t) => t.every((x, i) => i === 0 || x.minYears > t[i - 1].minYears), "ascending tiers");

export const weekdaysSchema = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .max(7)
  .refine((w) => new Set(w).size === w.length, "unique weekdays");

export const agreementRulesSchema = z
  .object({
    tiers: tiersSchema,
    seniorityCutoff: monthDaySchema,
    proportionalDivisor: z.number().int().min(1).max(60).nullable(),
    startRule: z.enum(["any", "monday"]),
    noticeDays: z.number().int().min(0).max(180),
    windowStart: monthDaySchema,
    windowEnd: monthDaySchema,
    minFractionDays: z.number().int().min(0).max(60),
    expires: z.boolean(),
    expiryMonthDay: monthDaySchema,
    carryoverMaxRatio: z.number().min(0).max(1),
    businessWeekdays: weekdaysSchema,
    nonWorkingDaysOff: z.boolean().nullable(),
  })
  .strict();

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Payload of upsert_labor_agreement (every key optional on update). */
export const agreementPatchSchema = agreementRulesSchema.partial().extend({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(30).nullable().optional(),
  kind: z.enum(["law", "cct", "company"]).optional(),
  templateKey: z
    .string()
    .regex(/^[a-z0-9_]{1,40}$/)
    .nullable()
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
});

export const upsertAgreementInput = z.object({
  id: uuid.nullable(),
  version: z.number().int().nullable(),
  patch: agreementPatchSchema,
});

export const createFromTemplateInput = z.object({
  templateKey: z.string().regex(/^[a-z0-9_]{1,40}$/),
});

export const archiveAgreementInput = z.object({ id: uuid, archived: z.boolean() });

export const agreementDaysInput = z.object({
  agreementId: uuid,
  year: z.number().int().min(2000).max(2100),
});

export const saveAgreementDaysInput = agreementDaysInput.extend({
  days: z
    .array(
      z.object({
        onDate: isoDate,
        name: z.string().trim().min(1).max(120),
        kind: z.enum(["holiday", "non_working"]),
      }),
    )
    .max(20),
});

export const assignAgreementInput = z.object({
  employeeIds: z.array(uuid).min(1).max(500),
  agreementId: uuid.nullable(),
  effectiveFrom: isoDate,
  category: z.string().trim().max(60).nullable().optional(),
});

export const deleteAssignmentInput = z.object({ id: uuid });

export const setDefaultInput = z.object({
  scope: z.enum(["organization", "location", "department"]),
  targetId: uuid.nullable(),
  agreementId: uuid.nullable(),
});

export const employeeRegimeInput = z.object({ employeeId: uuid });
