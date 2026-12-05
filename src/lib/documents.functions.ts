/**
 * Documents server functions (B3 design 3.2; B6: electronic acknowledgement, docs/B6-DESIGN.md
 * §7.2). The manual "mark as signed" is gone: only the paper signature with a scan remains.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { DOC_CATEGORY_SLUGS } from "@/lib/doc-categories";
import { formDataValidator } from "@/lib/files/form-data";
import { validateFiles, withFilesContext } from "@/lib/files/server-fn";
import { isoDate } from "@/lib/people/schemas";

const uuid = z.string().uuid();
const documentService = () => import("@/server/documents/service");

export const listDocumentsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, ["documents"], "view", async (ctx) =>
      (await documentService()).listDocuments(ctx),
    ),
  );

/** `recipientIds` travels as a JSON array string (FormData has no arrays). */
const recipientIds = z
  .string()
  .max(200 * 40)
  .transform((value, ctx) => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "not json" });
      return z.NEVER;
    }
  })
  .pipe(z.array(uuid).min(1).max(200));

const createDocumentFields = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.enum(DOC_CATEGORY_SLUGS),
  message: z.string().trim().max(2000).optional(),
  dueDate: isoDate.optional(),
  recipientIds,
});

/** FormData: `name`, `category`, `message?`, `dueDate?`, `recipientIds` (JSON), `file?` (PDF). */
export const createDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(createDocumentFields, "optional"))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).createDocument(ctx, data),
    ),
  );

const recipientInput = validateFiles(z.object({ recipientId: uuid }));

export const remindDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(recipientInput)
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).remindDocument(ctx, data.recipientId),
    ),
  );

export const cancelDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(recipientInput)
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).cancelDocument(ctx, data.recipientId),
    ),
  );

const signatureService = () => import("@/server/signatures/service");

export const previewSignatureRecipientsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateFiles(z.object({ employeeIds: z.array(uuid).min(1).max(200) })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await signatureService()).previewSignatureRecipients(ctx, data.employeeIds),
    ),
  );

const sendForSignatureFields = createDocumentFields.extend({
  expiresInDays: z.coerce.number().int().min(1).max(90).default(30),
});

/**
 * FormData: `name`, `category`, `message?`, `dueDate?`, `recipientIds` (JSON),
 * `expiresInDays?` (1-90, default 30), `file` (PDF, required).
 */
export const sendDocumentForSignatureFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(sendForSignatureFields, "required"))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await signatureService()).sendDocumentForSignature(ctx, data),
    ),
  );

export const issueSignatureLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validateFiles(
      z.object({ recipientId: uuid, expiresInDays: z.number().int().min(1).max(90).default(30) }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await signatureService()).issueSignatureLink(ctx, data),
    ),
  );

/** FormData: `recipientId`, `file` (scan: PDF or image). Needs documents:edit and records:edit. */
export const markDocumentSignedOfflineFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(z.object({ recipientId: uuid }), "required"))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) => {
      if (ctx.access.records !== "edit") {
        const { SignatureError } = await import("@/server/signatures/errors");
        throw new SignatureError("forbidden");
      }
      return (await signatureService()).markDocumentSignedOffline(ctx, data);
    }),
  );

export const listSignatureEventsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(recipientInput)
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "view", async (ctx) =>
      (await signatureService()).listSignatureEvents(ctx, data.recipientId),
    ),
  );
