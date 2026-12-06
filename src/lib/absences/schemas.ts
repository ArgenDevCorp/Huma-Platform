/** zod inputs of the absences server functions (the RPCs validate everything again). */
import { z } from "zod";
import { ABSENT_PERIODS, HALF_DAYS } from "./types";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const absenceInput = z
  .object({
    employeeId: uuid,
    typeId: uuid,
    startOn: isoDate,
    endOn: isoDate,
    halfDay: z.enum(HALF_DAYS).default("none"),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((a) => a.endOn >= a.startOn, { message: "range" })
  .refine((a) => a.halfDay !== "both" || a.endOn > a.startOn, { message: "half day" });
export type AbsenceInput = z.input<typeof absenceInput>;

export const createAbsenceInput = z.object({ absence: absenceInput });
export const updateAbsenceInput = z.object({
  id: uuid,
  version: z.number().int().min(1),
  absence: absenceInput,
});
export const absenceIdInput = z.object({ id: uuid });

export const absenceTypeInput = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  paid: z.boolean(),
  countsAgainstBalance: z.boolean(),
  requiresProof: z.boolean(),
  countsAsWorked: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000),
  // B14 part B (decision 8): the RPC rejects a notice that counts or has a minimum (22023).
  selfService: z.enum(["hr_only", "request", "notice"]).optional(),
  minNoticeDays: z.number().int().min(0).max(365).optional(),
  minRequestDays: z
    .number()
    .min(0)
    .max(60)
    .refine((n) => Number.isInteger(n * 2), { message: "half" })
    .optional(),
});
export type AbsenceTypeInput = z.input<typeof absenceTypeInput>;

export const upsertAbsenceTypeInput = z.object({ id: uuid.nullable(), type: absenceTypeInput });
export const archiveAbsenceTypeInput = z.object({ id: uuid, archived: z.boolean() });

export const listAbsencesInput = z
  .object({ from: isoDate, to: isoDate, employeeId: uuid.optional() })
  .refine((r) => r.to >= r.from, { message: "range" });

export const BALANCES_PAGE_SIZE = 50;

/** Paged by 50 people (Workers Free subrequest budget, B17 T7). */
export const balancesInput = z.object({
  year: z.number().int().min(2000).max(2100),
  employeeId: uuid.optional(),
  departmentId: uuid.optional(),
  search: z.string().trim().max(100).optional(),
  page: z.number().int().min(0).max(1000).default(0),
});

/**
 * Preview dates are bounded to 2000–2100 (like `year` elsewhere): the ledger runs from
 * `ledger_start_year` to the request's year, so an unbounded year would build thousands of periods.
 */
const previewDate = isoDate.refine((s) => {
  const y = Number(s.slice(0, 4));
  return y >= 2000 && y <= 2100 && !Number.isNaN(Date.parse(s));
}, "year out of range");

export const previewAbsenceInput = z
  .object({
    employeeId: uuid,
    typeId: uuid.optional(),
    startOn: previewDate,
    endOn: previewDate,
    halfDay: z.enum(HALF_DAYS).default("none"),
    absenceId: uuid.optional(),
  })
  .refine((a) => a.endOn >= a.startOn, { message: "range" })
  .refine((a) => (Date.parse(a.endOn) - Date.parse(a.startOn)) / 86_400_000 <= 366, {
    message: "range too long",
  });

export const adjustmentInput = z.object({
  employeeId: uuid,
  year: z.number().int().min(2000).max(2100),
  days: z
    .number()
    .min(-365)
    .max(365)
    .refine((d) => d !== 0 && Number.isInteger(d * 2), { message: "half days" }),
  reason: z.string().trim().min(1).max(200),
  kind: z.enum(["correction", "carryover", "opening"]).default("correction"),
});

export const rangeInput = z
  .object({ from: isoDate, to: isoDate })
  .refine((r) => r.to >= r.from, { message: "range" });

export const absentPanelInput = z.object({
  period: z.enum(ABSENT_PERIODS).default("today"),
  departmentId: uuid.optional(),
});
