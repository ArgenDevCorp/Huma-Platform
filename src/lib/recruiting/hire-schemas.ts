import { z } from "zod";
import { hireInput, uuid } from "@/lib/people/schemas";
import { EMPLOYEE_STAGES } from "@/lib/people/types";
import { jobStatusSchema } from "./contracts";

export const recruitingHireInputSchema = z
  .object({
    orgId: uuid,
    jobId: uuid,
    applicationId: uuid,
    expectedVersion: z.number().int().positive(),
    hire: hireInput,
  })
  .strict();

export const recruitingHireRowSchema = z.object({
  employee_id: uuid,
  file_number: z.number().int().positive(),
  employee_stage: z.enum(EMPLOYEE_STAGES),
  application_version: z.number().int().positive(),
  job_status: jobStatusSchema,
});

export type RecruitingHireInput = z.input<typeof recruitingHireInputSchema>;
