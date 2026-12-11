import { z } from "zod";
import {
  jobDetailSchema,
  jobListInputSchema,
  jobPageSchema,
  jobSchema,
  stageTypeSchema,
} from "./contracts";

const id = z.guid();
const version = z.number().int().min(1).max(2_147_483_647);
const label = z.string().trim().min(1).max(120);
const org = { orgId: id };
const target = { jobId: id, expectedVersion: version };
const details = {
  title: label,
  description: z.string().nullable(),
  capacity: version,
  locationId: id.nullable().optional(),
  departmentId: id.nullable().optional(),
};
/** Suggested pipeline created with the vacancy (after "applied"), names in the UI language. */
const suggestedStage = z
  .object({ name: label, type: z.enum(["screening", "interview", "offer", "hired", "rejected"]) })
  .strict();
const teamRole = z.enum(["recruiter", "hiring_manager"]);
const teamAccess = z.enum(["view", "edit"]);

export const recruitingJobsInputSchema = jobListInputSchema.extend(org);
export const recruitingJobsLocationsInputSchema = z.object(org).strict();
export const recruitingJobsDepartmentsInputSchema = recruitingJobsLocationsInputSchema;
export const recruitingJobInputSchema = z.object({ ...org, jobId: id }).strict();

export const recruitingJobCommandSchema = z.discriminatedUnion("action", [
  z
    .object({
      ...org,
      ...details,
      action: z.literal("create"),
      appliedStageName: label,
      stages: z.array(suggestedStage).max(10).optional(),
    })
    .strict(),
  z
    .object({
      ...org,
      ...target,
      ...details,
      action: z.literal("update"),
      /** Omitted or null keeps the current owner. */
      ownerUserId: id.nullable().optional(),
    })
    .strict(),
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
      action: z.literal("delete_stage"),
      stageId: id,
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
const count = z.number().int().nonnegative();
/** List figures computed by recruiting_job_summaries; absent when they could not be read. */
export const recruitingJobSummarySchema = z.object({
  filled: count,
  active: count,
  newApplications: count,
  /** Applications still open on a closed or archived vacancy (not counted as active). */
  unresolved: count,
  ownerName: z.string().nullable(),
  myAccess: teamAccess,
  onTeam: z.boolean(),
});
export const recruitingJobListItemSchema = recruitingJobSchema.extend({
  summary: recruitingJobSummarySchema.optional(),
});
export const recruitingJobDetailSchema = jobDetailSchema.extend({
  version,
  myAccess: teamAccess,
  ownerName: z.string().nullable().optional(),
  team: z.array(
    z.object({ userId: id, role: teamRole, access: teamAccess, displayName: z.string() }),
  ),
  /** Members who could join the team; empty for readers. */
  candidates: z.array(z.object({ userId: id, displayName: z.string() })),
});
export const recruitingJobPageSchema = jobPageSchema.extend({
  items: z.array(recruitingJobListItemSchema),
});

export type RecruitingJobsInput = z.infer<typeof recruitingJobsInputSchema>;
export type RecruitingJobCommand = z.infer<typeof recruitingJobCommandSchema>;
export type RecruitingJobDetailView = z.infer<typeof recruitingJobDetailSchema>;
export type RecruitingJobListItem = z.infer<typeof recruitingJobListItemSchema>;
