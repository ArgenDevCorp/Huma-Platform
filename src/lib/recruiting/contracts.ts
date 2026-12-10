import { z } from "zod";

export const JOB_STATUSES = ["draft", "open", "paused", "closed", "archived"] as const;
export const STAGE_TYPES = [
  "applied",
  "screening",
  "interview",
  "offer",
  "hired",
  "rejected",
] as const;
// A stage categorizes a pipeline column; application status tracks its lifecycle.
export const APPLICATION_STATUSES = ["active", "rejected", "hired"] as const;
export const RECRUITING_ERROR_CODES = [
  "forbidden",
  "not_found",
  "invalid",
  "conflict",
  "capacity_reached",
  "file_not_ready",
] as const;

const uuid = z.guid();
const timestamp = z.string().datetime({ offset: true });
const label = z.string().trim().min(1);
const version = z.number().int().positive().safe();

export const jobStatusSchema = z.enum(JOB_STATUSES);
export const stageTypeSchema = z.enum(STAGE_TYPES);
export const applicationStatusSchema = z.enum(APPLICATION_STATUSES);
export const recruitingErrorCodeSchema = z.enum(RECRUITING_ERROR_CODES);

export const stageSchema = z.object({
  id: uuid,
  jobId: uuid,
  name: label,
  type: stageTypeSchema,
  position: z.number().int().nonnegative().safe(),
});

export const jobSchema = z.object({
  id: uuid,
  orgId: uuid,
  title: label,
  status: jobStatusSchema,
  capacity: z.number().int().positive().safe(),
  updatedAt: timestamp,
  description: z.string().nullable().optional(),
  /** Sede (public.locations of the same company). */
  locationId: uuid.nullable().optional(),
  /** Area (public.departments of the same company). */
  departmentId: uuid.nullable().optional(),
  /** Hiring owner (responsable); a label, it grants no access by itself. */
  ownerUserId: uuid.nullable().optional(),
});

export const jobDetailSchema = jobSchema.extend({
  stages: z.array(stageSchema),
});

export const candidateSchema = z.object({
  id: uuid,
  orgId: uuid,
  firstName: label,
  lastName: label,
  email: z.string().email().nullable().optional(),
});

export const applicationSchema = z.object({
  id: uuid,
  orgId: uuid,
  jobId: uuid,
  candidateId: uuid,
  stageId: uuid,
  status: applicationStatusSchema,
  version,
  updatedAt: timestamp,
  /** When the application entered its current stage (days in stage). */
  stageEnteredAt: timestamp.optional(),
  source: label.nullable().optional(),
  employeeId: uuid.nullable().optional(),
});

const historyBaseSchema = z.object({
  id: uuid,
  applicationId: uuid,
  occurredAt: timestamp,
  applicationVersion: version,
});

export const applicationHistorySchema = z.discriminatedUnion("type", [
  historyBaseSchema.extend({
    type: z.literal("application.created"),
    stageId: uuid,
  }),
  historyBaseSchema.extend({
    type: z.literal("application.stage_changed"),
    fromStageId: uuid,
    toStageId: uuid,
    /** Rejection reason code (company list); null for moves and reopenings. */
    reasonCode: z.string().nullable().optional(),
    /** Internal note of the team; never shown to the candidate. */
    note: z.string().nullable().optional(),
  }),
  historyBaseSchema.extend({
    type: z.literal("hire.confirmed"),
    employeeId: uuid,
  }),
]);

// Internal F1 lists sort by updatedAt DESC, then id DESC, and resume after the tuple.
// The server applies the cursor within the authorized organization and active filters.
export const recruitingCursorSchema = z
  .object({
    updatedAt: timestamp,
    id: uuid,
  })
  .strict();

const pagination = {
  cursor: recruitingCursorSchema.optional(),
  limit: z.number().int().min(1).max(100).default(25),
};

export const jobListInputSchema = z
  .object({
    ...pagination,
    status: jobStatusSchema.optional(),
    search: label.max(120).optional(),
    // "assigned" keeps the vacancies where the actor is on the team ("Mis vacantes").
    scope: z.enum(["assigned", "all"]).optional(),
  })
  .strict();

export const applicationListInputSchema = z
  .object({
    ...pagination,
    jobId: uuid,
    stageId: uuid.optional(),
    status: applicationStatusSchema.optional(),
    search: label.max(120).optional(),
  })
  .strict();

export const jobPageSchema = z.object({
  items: z.array(jobSchema),
  nextCursor: recruitingCursorSchema.nullable(),
});

export const applicationPageSchema = z.object({
  items: z.array(applicationSchema),
  nextCursor: recruitingCursorSchema.nullable(),
});

export const applicationVersionInputSchema = z
  .object({
    applicationId: uuid,
    expectedVersion: version,
  })
  .strict();

export const recruitingErrorSchema = z.object({
  code: recruitingErrorCodeSchema,
});

export type JobStatus = z.infer<typeof jobStatusSchema>;
export type StageType = z.infer<typeof stageTypeSchema>;
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;
export type RecruitingStage = z.infer<typeof stageSchema>;
export type RecruitingJob = z.infer<typeof jobSchema>;
export type RecruitingJobDetail = z.infer<typeof jobDetailSchema>;
export type RecruitingCandidate = z.infer<typeof candidateSchema>;
export type RecruitingApplication = z.infer<typeof applicationSchema>;
export type ApplicationHistoryEntry = z.infer<typeof applicationHistorySchema>;
export type RecruitingCursor = z.infer<typeof recruitingCursorSchema>;
export type JobListInput = z.input<typeof jobListInputSchema>;
export type ApplicationListInput = z.input<typeof applicationListInputSchema>;
export type JobPage = z.infer<typeof jobPageSchema>;
export type ApplicationPage = z.infer<typeof applicationPageSchema>;
export type ApplicationVersionInput = z.infer<typeof applicationVersionInputSchema>;
export type RecruitingErrorCode = z.infer<typeof recruitingErrorCodeSchema>;
export type RecruitingError = z.infer<typeof recruitingErrorSchema>;
