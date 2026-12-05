/** Documents-for-signature server functions (design 3.2). Signature stays manual. */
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
  .inputValidator(formDataValidator(createDocumentFields, "optional"))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).createDocument(ctx, data),
    ),
  );

const recipientInput = validateFiles(z.object({ recipientId: uuid }));

export const remindDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(recipientInput)
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).remindDocument(ctx, data.recipientId),
    ),
  );

export const cancelDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(recipientInput)
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).cancelDocument(ctx, data.recipientId),
    ),
  );

export const markDocumentSignedFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(recipientInput)
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await documentService()).markDocumentSigned(ctx, data.recipientId),
    ),
  );
