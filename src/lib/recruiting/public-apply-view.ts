import { z } from "zod";
import type {
  ApplyDefinition,
  ApplyErrorCode,
  ApplyFieldErrors,
  ApplyFormStatus,
  ApplySubmission,
  ApplyValue,
} from "@/components/recruiting/careers/apply/apply-model";
import type { CareersSource } from "./careers-seo";
import { CONTACT_FIELDS, readContactFields } from "./posting-facts";
import type { PublicApplyConfirmationState } from "@/components/recruiting/careers/apply/public-apply-confirmation";

const fieldCode = z.enum(["required", "invalid", "email", "pdf", "file_too_large"]);
const questionId = z
  .string()
  .min(1)
  .max(100)
  .refine((key) => !Object.hasOwn(Object.prototype, key));
const questionCommon = {
  id: questionId,
  label: z.string().min(1).max(4000),
  help: z.string().max(4000).optional(),
  required: z.boolean().default(false),
};
const publishedQuestion = z.discriminatedUnion("type", [
  z.object({ ...questionCommon, type: z.literal("short_text") }),
  z.object({ ...questionCommon, type: z.literal("long_text") }),
  z.object({
    ...questionCommon,
    type: z.literal("single_choice"),
    options: z.array(z.string().min(1).max(4000)).min(1),
  }),
  z.object({ ...questionCommon, type: z.literal("yes_no") }),
]);
const publishedDefinition = z.object({
  questionsVersion: z.number().int().positive(),
  privacyVersion: z.number().int().positive(),
  privacyNotice: z.string().trim().min(1),
  questions: z
    .array(publishedQuestion)
    .refine((questions) => new Set(questions.map(({ id }) => id)).size === questions.length),
  /** P1.6; a form saved before it has none. Unknown keys or modes are ignored. */
  contactFields: z.unknown().optional().transform(readContactFields),
  turnstileSiteKey: z.string().min(1).nullish(),
});
const confirmationResponse = z.object({
  status: z.enum(["ready", "link_unavailable", "confirmed", "job_closed"]),
  confirmedAt: z.string().optional(),
  organizationName: z.string().optional(),
  jobTitle: z.string().optional(),
  orgSlug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .optional()
    .catch(undefined),
  logoUrl: z.string().url().optional().catch(undefined),
  /** P1.3 accent (already checked for AA on the server), P1.7 response time, P1.9 contact. */
  accent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .optional()
    .catch(undefined),
  responseDays: z.number().int().min(1).max(90).optional().catch(undefined),
  contactEmail: z.string().email().max(254).optional().catch(undefined),
});

export function readApplyDefinition(input: unknown) {
  const result = publishedDefinition.safeParse(input);
  if (!result.success) return null;
  const data = result.data;
  const definition: ApplyDefinition = {
    questionsVersion: data.questionsVersion,
    privacyVersion: data.privacyVersion,
    privacyText: data.privacyNotice,
    contactFields: data.contactFields,
    questions: data.questions.map((question) => {
      if (question.type === "short_text") return { ...question, maxLength: 300 };
      if (question.type === "long_text") return { ...question, maxLength: 4000 };
      if (question.type === "single_choice") {
        return {
          ...question,
          options: [...new Set(question.options)].map((option) => ({ id: option, label: option })),
        };
      }
      return question;
    }),
  };
  return { definition, siteKey: data.turnstileSiteKey ?? null };
}

/**
 * What the posting page offers: the form ("open"), a "paused" notice while the abuse protection
 * pauses public applications (the definition is `{ paused: true }`), or nothing ("closed": no
 * form, public apply off, captcha not configured, or the read failed).
 */
export function publicApplyState(input: unknown): "open" | "paused" | "closed" {
  if (readApplyDefinition(input)) return "open";
  return z.object({ paused: z.literal(true) }).safeParse(input).success ? "paused" : "closed";
}

/**
 * Result of re-reading the definition from the form ("Revisar el formulario actualizado"):
 * the new form, the vacancy closed (no definition), applications paused, or a failed read.
 */
export function reviewedApplyDefinition(
  input: unknown,
):
  | { kind: "ok"; form: NonNullable<ReturnType<typeof readApplyDefinition>> }
  | { kind: "job_closed" | "paused" | "failed" } {
  if (input === null) return { kind: "job_closed" };
  const form = readApplyDefinition(input);
  if (form) return { kind: "ok", form };
  return { kind: publicApplyState(input) === "paused" ? "paused" : "failed" };
}

export function retainCompatibleAnswers(
  value: ApplyValue,
  previous: ApplyDefinition,
  current: ApplyDefinition,
): ApplyValue {
  const answers: Record<string, string> = {};
  for (const question of current.questions) {
    const original = previous.questions.find(({ id }) => id === question.id);
    const answer = value.answers[question.id];
    if (!answer || original?.type !== question.type) continue;
    if (question.type === "single_choice" && !question.options.some(({ id }) => id === answer))
      continue;
    if (question.type === "yes_no" && answer !== "yes" && answer !== "no") continue;
    if ("maxLength" in question && answer.trim().length > question.maxLength) continue;
    answers[question.id] = answer;
  }
  // Contact values stay while the field is still asked (the RPC validates them again).
  const contact = Object.fromEntries(
    CONTACT_FIELDS.map((field) => [field, current.contactFields[field] ? value[field] : ""]),
  ) as Pick<ApplyValue, (typeof CONTACT_FIELDS)[number]>;
  return { ...value, ...contact, answers, cv: null, acceptedPrivacy: false };
}

export function captureFormData(
  orgSlug: string,
  jobSlug: string,
  submission: ApplySubmission,
  definition: ApplyDefinition,
  source?: CareersSource,
) {
  const form = new FormData();
  const questionTypes = new Map(definition.questions.map(({ id, type }) => [id, type]));
  const answers = Object.fromEntries(
    submission.answers.map(({ questionId, value }) => [
      questionId,
      questionTypes.get(questionId) === "yes_no" ? value === "yes" : value,
    ]),
  );
  for (const [key, value] of Object.entries({
    orgSlug,
    jobSlug,
    requestId: submission.requestId,
    firstName: submission.firstName,
    lastName: submission.lastName,
    email: submission.email,
    questionsVersion: submission.questionsVersion,
    privacyVersion: submission.privacyVersion,
    privacyAccepted: submission.acceptedPrivacy,
    answers: JSON.stringify(answers),
    contact: Object.keys(submission.contact).length
      ? JSON.stringify(submission.contact)
      : undefined,
    turnstileToken: submission.captchaToken,
    source,
  })) {
    if (value !== undefined) form.set(key, String(value));
  }
  return form;
}

const captureResponse = z.object({
  status: z.string(),
  fields: z.record(z.string(), z.unknown()).optional(),
  retryAfterSeconds: z.number().finite().positive().optional(),
});

export function captureState(
  input: unknown,
  definition: ApplyDefinition,
): ApplyFormStatus | { kind: "check_email" } {
  const result = captureResponse.safeParse(input);
  if (!result.success) return { kind: "failed" };
  switch (result.data.status) {
    case "captcha_error":
      return { kind: "captcha_required" };
    case "check_email":
    case "captcha_required":
    case "form_changed":
    case "job_closed":
    case "file_too_large":
      return { kind: result.data.status };
    case "form_unavailable":
      return { kind: "job_closed" };
    case "rate_limited":
      return { kind: "rate_limited", retryAfterSeconds: result.data.retryAfterSeconds };
    case "invalid": {
      const fields: ApplyFieldErrors = {};
      const candidates: readonly (keyof ApplyFieldErrors)[] = [
        "firstName",
        "lastName",
        "email",
        ...CONTACT_FIELDS,
        ...definition.questions.map(({ id }) => `question:${id}` as const),
        // Same order as on screen and as applyFieldErrors: privacy is the last section.
        "privacy",
      ];
      for (const field of candidates) {
        const code = fieldCode.safeParse(result.data.fields?.[field]);
        if (code.success) fields[field] = code.data satisfies ApplyErrorCode;
      }
      return Object.keys(fields).length ? { kind: "invalid", fields } : { kind: "failed" };
    }
    default:
      return { kind: "failed" };
  }
}

export function confirmationState(
  input: unknown,
  retry: "view" | "confirm",
): PublicApplyConfirmationState {
  const response = confirmationResponse.safeParse(input);
  if (!response.success) return { kind: "failed", retry };
  const {
    status,
    confirmedAt,
    organizationName,
    jobTitle,
    orgSlug,
    logoUrl,
    accent,
    responseDays,
    contactEmail,
  } = response.data;
  const posting = {
    company: organizationName,
    jobTitle,
    orgSlug,
    logoUrl,
    accent,
    responseDays,
    contactEmail,
  };
  return status === "confirmed"
    ? { kind: status, confirmedAt, ...posting }
    : status === "ready"
      ? { kind: status, ...posting }
      : { kind: status };
}

export function maskApplyEmail(email: string) {
  const [local, domain] = email.split("@");
  const initial = Array.from(local)[0];
  return initial && domain ? `${initial}***@${domain}` : undefined;
}
