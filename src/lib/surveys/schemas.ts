/**
 * zod schemas of the survey server functions. `surveyQuestions` replicates
 * `private.survey_questions_valid` and `surveyAnswersValid` replicates
 * `private.survey_answers_valid` (docs/B5-DESIGN.md §2.3): the database is the authority,
 * these only fail fast with a 400 before the RPC.
 */
import { z } from "zod";
import { CATEGORY_KEYS, DIMENSION_KEYS, QUESTION_TYPES } from "./dimensions";
import { SURVEY_IDENTITY_FIELDS, SURVEY_IDENTITY_MODES, type SurveyQuestion } from "./types";

export const uuid = z.guid();

export const QUESTION_ID = /^[a-z0-9_-]{1,40}$/;
export const HUMA_KEY = /^[a-z0-9_-]{1,40}$/;
/** Derived link token (B4, decision 3): 32 bytes base64url. */
export const SURVEY_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const MAX_QUESTIONS = 60;
export const MAX_TEXT_ANSWER = 2000;

const singleLine = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/[\r\n]/.test(v), "no line breaks");

export const surveyQuestion = z
  .object({
    id: z.string().regex(QUESTION_ID),
    type: z.enum(QUESTION_TYPES),
    text: singleLine(300),
    dimension: z.enum(DIMENSION_KEYS).optional(),
    required: z.boolean().optional(),
    tone: z.enum(["positive", "negative"]).optional(),
  })
  .strict();

export const surveyQuestions = z
  .array(surveyQuestion)
  .min(1)
  .max(MAX_QUESTIONS)
  .refine((qs) => new Set(qs.map((q) => q.id)).size === qs.length, "duplicate question id");

export const categoryKey = z.enum(CATEGORY_KEYS);

export const surveyName = singleLine(120);

export const templatePayload = z.object({
  name: surveyName,
  description: z.string().trim().max(500).nullish(),
  categoryKey,
  questions: surveyQuestions,
  humaKey: z.string().regex(HUMA_KEY).optional(),
});

export const upsertTemplateInput = z.object({
  id: uuid.nullable(),
  payload: templatePayload,
});

/** Copy of a catalog template into the company (the server fills the texts). */
export const copyHumaTemplateInput = z.object({ humaKey: z.string().regex(HUMA_KEY) });

export const templateIdInput = z.object({ id: uuid });

export const surveyAudience = z.discriminatedUnion("type", [
  z.object({ type: z.literal("all") }),
  z.object({
    type: z.enum(["departments", "locations"]),
    ids: z.array(uuid).min(1).max(50),
  }),
  z.object({ type: z.literal("recent_hires"), days: z.number().int().min(1).max(365) }),
]);

export const previewAudienceInput = z.object({ audience: surveyAudience });

const isoDateTime = z.string().datetime({ offset: true });

export const launchSurveyInput = z
  .object({
    templateId: uuid.nullable(),
    name: surveyName,
    categoryKey: categoryKey.exclude(["lifecycle"]),
    questions: surveyQuestions,
    audience: surveyAudience,
    opensAt: isoDateTime.nullish(),
    closesAt: isoDateTime,
    reminderOffsetsDays: z.array(z.number().int().min(1).max(30)).max(3).default([3]),
    // Absent = anonymous. The database refuses identified surveys while the flag is off.
    identityMode: z.enum(SURVEY_IDENTITY_MODES).optional(),
    identityFields: z.array(z.enum(SURVEY_IDENTITY_FIELDS)).max(3).optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.identityMode === "identified") !== (v.identityFields?.length ?? 0) > 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["identityFields"], message: "identity" });
    }
    const opens = v.opensAt ? Date.parse(v.opensAt) : Date.now();
    const closes = Date.parse(v.closesAt);
    if (!(closes > opens + 3_600_000) || closes > opens + 90 * 86_400_000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["closesAt"], message: "window" });
    }
  });
export type LaunchSurveyInput = z.infer<typeof launchSurveyInput>;

export const campaignIdInput = z.object({ campaignId: uuid });

export const surveyCut = z.enum(["none", "department", "location", "tenure"]);
export const surveyPeriod = z.string().regex(/^\d{4}-Q[1-4]$/);

export const participationInput = z.object({ campaignId: uuid, cut: surveyCut.default("none") });

export const resultsInput = z.object({
  campaignId: uuid,
  cut: surveyCut.default("none"),
  period: surveyPeriod.nullish(),
});

export const surveySettingsPatch = z
  .object({
    lifecycleOnboardingEnabled: z.boolean().optional(),
    lifecycleExitEnabled: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "empty patch");

export const analyticsGoalsInput = z.object({
  favorabilityTarget: z.number().int().min(0).max(100),
  enpsTarget: z.number().int().min(-100).max(100),
  turnoverTarget: z.number().int().min(0).max(100),
  earlyExitTarget: z.number().int().min(0).max(100),
  onboardingTarget: z.number().int().min(0).max(100),
  costPerExit: z.number().int().min(0).max(10_000_000),
});

/** Public inputs: anything that is not a 43-char token is answered `invalid` without a lookup. */
export const resolveSurveyInput = z.object({ token: z.string().max(200) });

export const surveyAnswers = z
  .record(z.string().regex(QUESTION_ID), z.union([z.number(), z.boolean(), z.string()]))
  .refine((v) => Object.keys(v).length <= MAX_QUESTIONS, "too many answers");

export const submitSurveyInput = z.object({
  token: z.string().max(200),
  answers: surveyAnswers,
});

/** Same rules as `private.survey_answers_valid`; returns the trimmed answers or null. */
export function surveyAnswersValid(
  questions: readonly SurveyQuestion[],
  answers: Record<string, unknown>,
): Record<string, number | boolean | string> | null {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const out: Record<string, number | boolean | string> = {};
  for (const [id, value] of Object.entries(answers)) {
    const q = byId.get(id);
    if (!q) return null;
    switch (q.type) {
      case "scale":
        if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) return null;
        out[id] = value as number;
        break;
      case "nps":
        if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 10) {
          return null;
        }
        out[id] = value as number;
        break;
      case "yes_no":
        if (typeof value !== "boolean") return null;
        out[id] = value;
        break;
      case "text": {
        if (typeof value !== "string") return null;
        const text = value.trim();
        if (text.length < 1 || text.length > MAX_TEXT_ANSWER) return null;
        out[id] = text;
        break;
      }
    }
  }
  for (const q of questions) if (q.required && !(q.id in out)) return null;
  return out;
}
