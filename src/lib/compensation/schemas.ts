import { z } from "zod";
import { isoDate, uuid } from "@/lib/people/schemas";
import { COMPENSATION_PERIODS, COMPENSATION_REASONS } from "./types";

export const compensationEntry = z
  .object({
    effectiveOn: isoDate,
    /** Decimal with up to 2 decimals; validated again (normalizeAmount) before sealing. */
    amount: z
      .string()
      .trim()
      .regex(/^\d{1,12}(\.\d{1,2})?$/),
    currency: z.string().regex(/^[A-Z]{3}$/),
    period: z.enum(COMPENSATION_PERIODS),
    reason: z.enum(COMPENSATION_REASONS),
  })
  .strict();
export type CompensationEntryInput = z.input<typeof compensationEntry>;

export const listCompensationsInput = z.object({ employeeId: uuid }).strict();
export const recordCompensationInput = z
  .object({ employeeId: uuid, entry: compensationEntry })
  .strict();
export const voidCompensationInput = z
  .object({ id: uuid, reason: z.string().trim().min(1).max(200) })
  .strict();
