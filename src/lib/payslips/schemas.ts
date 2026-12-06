/** zod schemas of the payslip server functions (B15 T4). */
import { z } from "zod";
import { isoDate } from "@/lib/people/schemas";
import { MATCH_CHUNK } from "./limits";
import { PAYSLIP_BATCH_KINDS } from "./types";

export const uuid = z.string().uuid();
const period = isoDate.refine((v) => v.endsWith("-01"), "period must be a first day");
const reminderDays = z.array(z.number().int().min(1).max(60)).max(5);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const settingsPatch = z
  .object({
    linkDays: z.number().int().min(1).max(90),
    reminderDays,
    escalateAfterDays: z.number().int().min(1).max(60).nullable(),
    sendHourLocal: z.number().int().min(0).max(23),
    matchByFileNumber: z.boolean(),
    fileNumberLabels: z.array(z.string().trim().min(1).max(30)).max(10),
  })
  .partial();

export const createBatchInput = z.object({
  period,
  kind: z.enum(PAYSLIP_BATCH_KINDS),
  label: z.string().trim().min(1).max(80),
  documentName: z.string().trim().min(1).max(200),
  message: z.string().trim().max(2000).optional(),
  dueDate: isoDate.optional(),
  linkDays: z.number().int().min(1).max(90).optional(),
  reminderDays: reminderDays.optional(),
  escalateAfterDays: z.number().int().min(1).max(60).nullable().optional(),
  sourceKind: z.enum(["split_pdf", "zip", "files"]),
  sourceName: z.string().max(500).nullable().optional(),
  sourceSha256: sha256.nullable().optional(),
  sourcePages: z.number().int().min(1).max(3000).nullable().optional(),
  sourceSigned: z.boolean().optional(),
});

export const updateBatchInput = z.object({
  batchId: uuid,
  patch: z
    .object({
      label: z.string().trim().min(1).max(80),
      documentName: z.string().trim().min(1).max(200),
      message: z.string().trim().max(2000),
      dueDate: isoDate.nullable(),
      linkDays: z.number().int().min(1).max(90),
      reminderDays,
      escalateAfterDays: z.number().int().min(1).max(60).nullable(),
      sourceSha256: sha256.nullable(),
      sourcePages: z.number().int().min(1).max(3000).nullable(),
    })
    .partial(),
});

export const batchInput = z.object({ batchId: uuid });
export const itemInput = z.object({ itemId: uuid });
export const recipientInput = z.object({ recipientId: uuid });

export const PAYSLIP_STATUS_FILTERS = [
  "all",
  "ready",
  "waiting_scan",
  "failed",
  "pending",
  "viewed",
  "expired",
  "overdue",
  "signed",
  "declined",
  "signed_offline",
  "cancelled",
  "replaced",
  "voided",
] as const;
export type PayslipStatusFilter = (typeof PAYSLIP_STATUS_FILTERS)[number];

export const itemFilter = z.object({
  status: z.enum(PAYSLIP_STATUS_FILTERS).default("all"),
  departmentId: uuid.optional(),
  locationId: uuid.optional(),
  managerId: uuid.optional(),
  search: z.string().trim().max(100).optional(),
});
export type PayslipItemFilter = z.infer<typeof itemFilter>;

export const listItemsInput = z.object({
  batchId: uuid,
  filter: itemFilter.default({ status: "all" }),
  page: z.number().int().min(0).max(1000).default(0),
  pageSize: z.number().int().min(10).max(200).default(50),
});

export const matchInput = z.object({
  period,
  items: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        cuil: z
          .string()
          .regex(/^\d{11}$/)
          .nullable(),
        fileNumber: z.number().int().min(0).max(999_999_999).nullable(),
      }),
    )
    .min(1)
    .max(MATCH_CHUNK),
});

const methodEnum = z.enum(["cuil_confirmed", "cuil_dni", "file_number", "manual"]);

/** Fields of the upload FormData (everything travels as text). */
export const uploadFields = z.object({
  batchId: uuid,
  employeeId: uuid,
  method: methodEnum,
  cuil: z
    .string()
    .regex(/^\d{11}$/)
    .optional(),
  fileNumber: z.coerce.number().int().min(0).max(999_999_999).optional(),
  source: z.enum(["text", "file_name"]).optional(),
  pageFrom: z.coerce.number().int().min(1).max(3000).optional(),
  pageTo: z.coerce.number().int().min(1).max(3000).optional(),
  sourceEntry: z.string().max(500).optional(),
});

export const replaceFields = uploadFields.omit({ batchId: true, employeeId: true }).extend({
  itemId: uuid,
});

export const itemsInput = z.object({ batchId: uuid, itemIds: z.array(uuid).min(1).max(2000) });
export const reasonInput = z.object({ itemId: uuid, reason: z.string().trim().min(3).max(500) });
export const cancelItemInput = z.object({
  itemId: uuid,
  reason: z.string().trim().min(3).max(500).optional(),
});
export const remindManyInput = z.object({
  batchId: uuid,
  recipientIds: z.array(uuid).min(1).max(500),
});
export const reissueManyInput = z.object({
  batchId: uuid,
  recipientIds: z.array(uuid).min(1).max(200),
});
export const downloadInput = z.object({
  recipientId: uuid,
  kind: z.enum(["payslip", "evidence", "offline"]),
});
export const employeeInput = z.object({ employeeId: uuid });
export const periodInput = z.object({ period });
