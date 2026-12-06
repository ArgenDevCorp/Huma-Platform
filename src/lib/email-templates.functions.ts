/** Mail templates, sends from the app and send history (B4 T5). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { withFilesContext } from "@/lib/files/server-fn";
import { isoDate } from "@/lib/people/schemas";
import { isHtmlBody, normalizeStoredBody } from "@/lib/email-templates/rich-text";

const service = () => import("@/server/email/templates/service");

/** zod validation that answers 400 `invalid`. */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { EmailTemplateError } = await import("@/server/email/templates/errors");
    throw new EmailTemplateError("invalid");
  };
}

// Same limits as the `email_templates` checks; no CR/LF in name or subject (no header injection).
const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\r\n]*$/);

const fields = z
  .object({
    name: oneLine(120),
    subject: oneLine(200),
    // Rich bodies are rebuilt from the allowlist before they reach the database.
    body: z.string().min(1).max(20000).transform(normalizeStoredBody).pipe(z.string().min(1)),
  })
  // B16: the format travels explicitly (the database also derives it when absent).
  .transform((f) => ({
    ...f,
    bodyFormat: isHtmlBody(f.body) ? ("html" as const) : ("text" as const),
  }));

const ref = z.union([
  z.object({ templateId: z.string().uuid() }).strict(),
  z.object({ sourceKey: z.string().regex(/^[a-z0-9_.-]{1,64}$/) }).strict(),
]);

export const listEmailTemplatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, ["templates"], "view", async (ctx) =>
      (await service()).listEmailTemplates(ctx),
    ),
  );

export const createEmailTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(fields))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).createEmailTemplate(ctx, data),
    ),
  );

export const updateEmailTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ ref, fields })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).updateEmailTemplate(ctx, data.ref, data.fields),
    ),
  );

export const archiveEmailTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ ref })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).archiveEmailTemplate(ctx, data.ref),
    ),
  );

/** Recipients are ids of employees or members of the company, never addresses (decision 6). */
export const sendEmailTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z.object({
        ref,
        recipients: z
          .array(z.object({ type: z.enum(["employee", "member"]), id: z.string().uuid() }).strict())
          .min(1)
          .max(50),
        params: z
          .object({
            eventDate: isoDate.optional(),
            eventTitle: z.string().trim().min(1).max(200).optional(),
          })
          .strict()
          .optional(),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).sendEmailTemplate(ctx, data),
    ),
  );

/** Owner/admin only: any member passes here and `list_email_outbox` answers 403 otherwise. */
export const listEmailHistoryFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ before: z.string().datetime({ offset: true }).optional() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).listEmailHistory(ctx, data),
    ),
  );

/** B16: saved versions of a template (last 50), newest first. */
export const listEmailTemplateVersionsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: z.string().uuid() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "view", async (ctx) =>
      (await service()).listEmailTemplateVersions(ctx, data.templateId),
    ),
  );

export const getEmailTemplateVersionFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ versionId: z.string().uuid() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "view", async (ctx) =>
      (await service()).getEmailTemplateVersion(ctx, data.versionId),
    ),
  );

/** B16: the saved template to the caller's own mail only ("[Prueba]", 10 per hour). */
export const sendEmailTemplateTestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: z.string().uuid() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).sendEmailTemplateTest(ctx, data.templateId),
    ),
  );
