import { z } from "zod";
import { recruitingApplicationInputSchema } from "./application-schemas";

const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const duration = z.number().int().min(5).max(240);
const timezone = z
  .string()
  .trim()
  .max(100)
  .refine((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  });
const version = z.number().int().min(1).max(2_147_483_647);
const identity = { interviewId: id };
const time = { startsAt: instant, durationMinutes: duration, timezone };

export const interviewInputSchema = recruitingApplicationInputSchema.extend(identity);
export const addInterviewNoteInputSchema = recruitingApplicationInputSchema.extend({
  body: z.string().trim().min(1).max(4000),
});

export const interviewCommandSchema = z.discriminatedUnion("action", [
  recruitingApplicationInputSchema.extend({
    action: z.literal("schedule"),
    interviewerUserId: id,
    ...time,
    canReadPeerEvaluations: z.boolean().default(false),
  }),
  interviewInputSchema.extend({
    action: z.literal("reschedule"),
    expectedVersion: version,
    ...time,
  }),
  interviewInputSchema.extend({ action: z.literal("cancel"), expectedVersion: version }),
]);

export const interviewEvaluationInputSchema = z
  .object({
    orgId: id,
    ...identity,
    score: z.number().int().min(1).max(5),
    feedback: z.string().trim().max(4000).nullish(),
  })
  .strict();

export const interviewSchema = z.object({
  id,
  interviewerUserId: id.nullable(),
  startsAt: instant,
  durationMinutes: duration,
  timezone: z.string(),
  canReadPeerEvaluations: z.boolean(),
  version,
  cancelledAt: instant.nullable(),
});

export const interviewNoteSchema = z.object({
  id,
  authorUserId: id.nullable(),
  body: z.string(),
  createdAt: instant,
});

export const interviewEvaluationSchema = z.object({
  interviewId: id,
  authorUserId: id.nullable(),
  score: z.number().int().min(1).max(5),
  feedback: z.string().nullable(),
  submittedAt: instant,
});

export type Interview = z.infer<typeof interviewSchema>;
export type InterviewCommand = z.infer<typeof interviewCommandSchema>;
export type InterviewCommandInput = z.input<typeof interviewCommandSchema>;
export type InterviewEvaluationInput = z.infer<typeof interviewEvaluationInputSchema>;
export type AddInterviewNoteInput = z.infer<typeof addInterviewNoteInputSchema>;
