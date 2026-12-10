import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";
import { CONTACT_FIELDS, readContactFields } from "@/lib/recruiting/posting-facts";

/** P1.6 mode per contact field; a missing key is not asked. */
const contactFieldsSchema = z.partialRecord(
  z.enum(CONTACT_FIELDS),
  z.enum(["optional", "required"]),
);

const questionTypes = ["short_text", "long_text", "single_choice", "yes_no"] as const;
export type PublicQuestionType = (typeof questionTypes)[number];

/** Same rules as private.recruiting_public_questions_valid. */
export const publicQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_]{1,40}$/),
    label: z.string().trim().min(1).max(300),
    help: z.string().trim().max(500).optional(),
    required: z.boolean(),
    type: z.enum(questionTypes),
    options: z.array(z.string().trim().min(1).max(200)).min(1).max(20).optional(),
  })
  .refine((question) => (question.type === "single_choice") === Boolean(question.options), {
    path: ["options"],
  })
  .refine(
    (question) => !question.options || new Set(question.options).size === question.options.length,
    {
      path: ["options"],
    },
  );
export type PublicQuestion = z.infer<typeof publicQuestionSchema>;

export const publicFormSchema = z.object({
  questionsVersion: z.number().int().min(0),
  privacyVersion: z.number().int().min(0),
  privacyNotice: z.string(),
  questions: z.array(publicQuestionSchema),
  contactFields: z.unknown().optional().transform(readContactFields),
});
export type PublicForm = z.infer<typeof publicFormSchema>;

const scope = z.object({ orgId: z.guid(), jobId: z.guid() });
const saveInput = scope.extend({
  expectedQuestionsVersion: z.number().int().min(0),
  expectedPrivacyVersion: z.number().int().min(0),
  privacyNotice: z.string().trim().min(1).max(20000),
  questions: z
    .array(publicQuestionSchema)
    .max(20)
    .refine((questions) => new Set(questions.map(({ id }) => id)).size === questions.length),
  contactFields: contactFieldsSchema,
});

const intakeSchema = z.object({
  acceptedAt: z.string(),
  questionsVersion: z.number().int(),
  privacyVersion: z.number().int(),
  /** P1.6 values the person left (phone, LinkedIn, portfolio); never fetched. */
  contact: z.partialRecord(z.enum(CONTACT_FIELDS), z.string()).catch({}),
  answers: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      type: z.string().nullable(),
      value: z.union([z.string(), z.boolean(), z.number(), z.null()]),
    }),
  ),
});
export type ApplicationIntake = z.infer<typeof intakeSchema>;

export const getRecruitingPublicFormFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    const { data: form, error } = await db.rpc("recruiting_public_form", {
      p_org: orgId,
      p_job: data.jobId,
    });
    if (error) failDb(error, "recruiting public form");
    return form ? publicFormSchema.parse(form) : null;
  });

export const saveRecruitingPublicFormFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(saveInput))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "edit");
    const { data: form, error } = await db.rpc("recruiting_save_public_form", {
      p_org: orgId,
      p_job: data.jobId,
      p_expected_questions_version: data.expectedQuestionsVersion,
      p_expected_privacy_version: data.expectedPrivacyVersion,
      p_questions: data.questions,
      p_privacy_notice: data.privacyNotice,
      p_contact_fields: data.contactFields,
    });
    if (error?.code === "40001") return { kind: "conflict" } as const;
    if (error?.code === "P0001" && error.message === "posting_required") {
      return { kind: "posting_required" } as const;
    }
    if (error) failDb(error, "save recruiting public form");
    return { kind: "ok", form: publicFormSchema.parse(form) } as const;
  });

export const getRecruitingApplicationIntakeFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope.extend({ applicationId: z.guid() })))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    const { data: intake, error } = await db.rpc("recruiting_application_intake", {
      p_org: orgId,
      p_job: data.jobId,
      p_application: data.applicationId,
    });
    if (error) failDb(error, "recruiting application intake");
    return intake ? intakeSchema.parse(intake) : null;
  });
