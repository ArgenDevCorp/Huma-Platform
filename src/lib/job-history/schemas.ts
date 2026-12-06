import { z } from "zod";
import { CONTRACT_TYPES, WORK_MODALITIES, WORK_SCHEDULES } from "@/lib/people/types";
import { isoDate, uuid } from "@/lib/people/schemas";

/** p_entry of add_job_history_entry (B19 decision 6). Present keys are the changed fields. */
export const jobEntry = z
  .object({
    effectiveOn: isoDate,
    reason: z.string().trim().min(1).max(200),
    position: z.string().trim().max(120).nullable().optional(),
    departmentId: uuid.optional(),
    locationId: uuid.nullable().optional(),
    managerId: uuid.nullable().optional(),
    modality: z.enum(WORK_MODALITIES).optional(),
    contractType: z.enum(CONTRACT_TYPES).nullable().optional(),
    workSchedule: z.enum(WORK_SCHEDULES).nullable().optional(),
  })
  .strict();
export type JobEntryInput = z.input<typeof jobEntry>;

export const listJobHistoryInput = z.object({ employeeId: uuid }).strict();
export const addJobEntryInput = z.object({ employeeId: uuid, entry: jobEntry }).strict();
export const voidJobEntryInput = z
  .object({ entryId: uuid, reason: z.string().trim().min(1).max(200) })
  .strict();
