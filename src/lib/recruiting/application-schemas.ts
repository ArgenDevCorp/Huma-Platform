import { z } from "zod";
import {
  applicationHistorySchema,
  applicationListInputSchema,
  applicationPageSchema,
  applicationSchema,
  applicationVersionInputSchema,
  candidateSchema,
} from "./contracts";

const id = z.string().uuid();
const scope = { orgId: id, jobId: id };
const label = z.string().trim().min(1).max(120);
const requiredReason = z.string().trim().min(1).max(500);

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
    reason: requiredReason.nullish(),
  }),
  transition.extend({
    action: z.literal("reject"),
    toStageId: id,
    reason: requiredReason,
  }),
  transition.extend({
    action: z.literal("reopen"),
    toStageId: id.nullish(),
    reason: requiredReason,
  }),
]);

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
