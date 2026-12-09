import { z } from "zod";
import {
  applicationHistorySchema,
  applicationListInputSchema,
  applicationPageSchema,
  applicationSchema,
  applicationVersionInputSchema,
  candidateSchema,
} from "./contracts";

const id = z.guid();
const scope = { orgId: id, jobId: id };
const label = z.string().trim().min(1).max(120);
const note = z.string().trim().min(1).max(500);
export const rejectionReasonCodeSchema = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);

export const recruitingApplicationsInputSchema = applicationListInputSchema.extend({ orgId: id });
export const recruitingApplicationInputSchema = z.object({ ...scope, applicationId: id }).strict();
export const addRecruitingApplicationSchema = z
  .object({
    ...scope,
    requestId: id,
    firstName: label,
    lastName: label,
    email: z.string().trim().email().max(254).nullish(),
    source: label.nullish(),
  })
  .strict();

const transition = applicationVersionInputSchema.extend(scope).extend({
  expectedVersion: z.number().int().min(1).max(2_147_483_647),
});
export const transitionRecruitingApplicationSchema = z.discriminatedUnion("action", [
  transition.extend({
    action: z.literal("move"),
    toStageId: id,
    note: note.nullish(),
  }),
  transition.extend({
    action: z.literal("reject"),
    toStageId: id,
    reasonCode: rejectionReasonCodeSchema,
    note: note.nullish(),
  }),
  transition.extend({
    action: z.literal("reopen"),
    toStageId: id.nullish(),
    note,
  }),
]);

export const rejectionReasonSchema = z.object({
  code: rejectionReasonCodeSchema,
  /** Null for built-in codes: the app translates them (atsApplication.reasons.<code>). */
  label: z.string().nullable(),
  active: z.boolean(),
  builtin: z.boolean(),
});
export const rejectionReasonsInputSchema = z.object({ orgId: id }).strict();
export const saveRejectionReasonsSchema = z
  .object({
    orgId: id,
    reasons: z
      .array(
        z
          .object({
            code: rejectionReasonCodeSchema,
            label: z.string().trim().min(1).max(120).nullable(),
            active: z.boolean(),
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict();
export type RejectionReason = z.infer<typeof rejectionReasonSchema>;

export const recruitingApplicationListItemSchema = applicationSchema.extend({
  candidate: candidateSchema,
});
export const recruitingApplicationDetailSchema = recruitingApplicationListItemSchema.extend({
  history: z.array(applicationHistorySchema),
});
export const recruitingApplicationsPageSchema = applicationPageSchema.extend({
  items: z.array(recruitingApplicationListItemSchema),
});
export type RecruitingApplicationsInput = z.infer<typeof recruitingApplicationsInputSchema>;
export type RecruitingApplicationListItem = z.infer<typeof recruitingApplicationListItemSchema>;
export type AddRecruitingApplicationInput = z.infer<typeof addRecruitingApplicationSchema>;
export type TransitionRecruitingApplicationInput = z.infer<
  typeof transitionRecruitingApplicationSchema
>;
