import { z } from "zod";
import {
  jobDetailSchema,
  jobListInputSchema,
  jobPageSchema,
  jobSchema,
  stageTypeSchema,
} from "./contracts";

const id = z.string().uuid();
const version = z.number().int().min(1).max(2_147_483_647);
const label = z.string().trim().min(1).max(120);
const org = { orgId: id };
const target = { jobId: id, expectedVersion: version };
const details = {
  title: label,
  description: z.string().nullable(),
  capacity: version,
};
const teamRole = z.enum(["recruiter", "hiring_manager"]);
const teamAccess = z.enum(["view", "edit"]);

export const recruitingJobsInputSchema = jobListInputSchema.extend(org);
export const recruitingJobInputSchema = z.object({ ...org, jobId: id }).strict();

export const recruitingJobCommandSchema = z.discriminatedUnion("action", [
  z
    .object({
      ...org,
      ...details,
      action: z.literal("create"),
      appliedStageName: label,
    })
    .strict(),
  z.object({ ...org, ...target, ...details, action: z.literal("update") }).strict(),
  z
    .object({
      ...org,
      ...target,
      action: z.literal("set_status"),
      status: z.enum(["open", "paused", "closed"]),
    })
    .strict(),
  z
    .object({
      ...org,
      ...target,
      action: z.literal("set_team_member"),
      userId: id,
      assignment: z.object({ role: teamRole, access: teamAccess }).strict().nullable(),
    })
    .strict(),
  z
    .object({
      ...org,
      ...target,
      action: z.literal("save_stage"),
      stageId: id.nullable(),
      name: label,
      type: stageTypeSchema,
    })
    .strict(),
  z
    .object({
      ...org,
      ...target,
      action: z.literal("reorder_stages"),
      stageIds: z.array(id).min(1),
    })
    .strict(),
]);

export const recruitingJobSchema = jobSchema.extend({ version });
export const recruitingJobDetailSchema = jobDetailSchema.extend({
  version,
  team: z.array(z.object({ userId: id, role: teamRole, access: teamAccess })),
});
export const recruitingJobPageSchema = jobPageSchema.extend({
  items: z.array(recruitingJobSchema),
});

export type RecruitingJobsInput = z.infer<typeof recruitingJobsInputSchema>;
export type RecruitingJobCommand = z.infer<typeof recruitingJobCommandSchema>;
