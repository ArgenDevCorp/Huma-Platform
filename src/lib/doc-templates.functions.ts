/**
 * Document templates with server-side PDF (B16 T5). Permissions are checked here before every
 * RPC: `requireModule` on the first module and `meets` for each extra module required at the
 * same time (`requireModule` with two modules is an OR). The RPCs check them again.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { withFilesContext } from "@/lib/files/server-fn";
import {
  blockPayloadSchema,
  docDraftSchema,
  docLocaleSchema,
  docTemplateMetaSchema,
  fieldValuesSchema,
  signOptionsSchema,
} from "@/lib/doc-templates/schemas";

const service = () => import("@/server/doc-templates/service");
const generate = () => import("@/server/doc-templates/generate");

/** zod validation that answers 400 `invalid` (never echoes values). */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { DocTemplateError } = await import("@/server/doc-templates/errors");
    throw new DocTemplateError("invalid");
  };
}

const uuid = z.string().uuid();
const mode = z.enum(["save", "sign"]);
const employeeIds = z.array(uuid).min(1).max(200);

// ---------------------------------------------------------------------------
// Reads: templates:view or documents:edit (the generation dialog reads published versions)
// ---------------------------------------------------------------------------
export const listDocTemplatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ locale: docLocaleSchema.optional() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates", "documents"], "view", async (ctx) => {
      await readGuard(ctx);
      return (await service()).listDocTemplates(ctx, data.locale);
    }),
  );

async function readGuard(ctx: import("@/server/people/context").PeopleContext) {
  const { meets } = await import("@/server/people/context");
  if (!meets(ctx.access, ["templates"], "view") && !meets(ctx.access, ["documents"], "edit")) {
    const { DocTemplateError } = await import("@/server/doc-templates/errors");
    throw new DocTemplateError("forbidden");
  }
}

export const getDocTemplateFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates", "documents"], "view", async (ctx) => {
      await readGuard(ctx);
      return (await service()).getDocTemplate(ctx, data.templateId);
    }),
  );

export const getDocTemplateVersionFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ versionId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates", "documents"], "view", async (ctx) => {
      await readGuard(ctx);
      return (await service()).getDocTemplateVersion(ctx, data.versionId);
    }),
  );

export const listTemplateBlocksFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, ["templates", "documents"], "view", async (ctx) => {
      await readGuard(ctx);
      return (await service()).listTemplateBlocks(ctx);
    }),
  );

// ---------------------------------------------------------------------------
// Templates and blocks: templates:edit
// ---------------------------------------------------------------------------
export const createDocTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(docTemplateMetaSchema))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).createDocTemplate(ctx, data),
    ),
  );

export const copyDocTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z.object({ sourceKey: z.string().regex(/^[a-z0-9_.-]{1,64}$/), locale: docLocaleSchema }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).copyDocTemplate(ctx, data.sourceKey, data.locale),
    ),
  );

export const updateDocTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: uuid, fields: docTemplateMetaSchema.partial() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).updateDocTemplate(ctx, data.templateId, data.fields),
    ),
  );

export const saveDocTemplateDraftFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z.object({
        templateId: uuid,
        draft: docDraftSchema,
        expectedRevision: z.number().int().min(1).nullable(),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).saveDocTemplateDraft(
        ctx,
        data.templateId,
        data.draft,
        data.expectedRevision,
      ),
    ),
  );

export const publishDocTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: uuid, expectedRevision: z.number().int().min(1) })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).publishDocTemplate(ctx, data.templateId, data.expectedRevision),
    ),
  );

export const discardDocTemplateDraftFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).discardDocTemplateDraft(ctx, data.templateId),
    ),
  );

export const restoreDocTemplateVersionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z.object({
        templateId: uuid,
        versionId: uuid,
        expectedRevision: z.number().int().min(1).nullable(),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).restoreDocTemplateVersion(
        ctx,
        data.templateId,
        data.versionId,
        data.expectedRevision,
      ),
    ),
  );

export const archiveDocTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ templateId: uuid, archived: z.boolean() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).archiveDocTemplate(ctx, data.templateId, data.archived),
    ),
  );

export const saveTemplateBlockFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ id: uuid.nullable(), payload: blockPayloadSchema })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).saveTemplateBlock(ctx, data.id, data.payload),
    ),
  );

export const archiveTemplateBlockFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ id: uuid, archived: z.boolean() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates"], "edit", async (ctx) =>
      (await service()).archiveTemplateBlock(ctx, data.id, data.archived),
    ),
  );

// ---------------------------------------------------------------------------
// Preview and generation
// ---------------------------------------------------------------------------
export const previewDocPdfFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z
        .object({
          locale: docLocaleSchema,
          versionId: uuid.optional(),
          draft: docDraftSchema.optional(),
          templateName: z.string().max(120).optional(),
          employeeId: uuid.optional(),
          values: fieldValuesSchema.optional(),
          mode: mode.optional(),
        })
        .strict(),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["templates", "documents"], "view", async (ctx) =>
      (await generate()).previewPdf(ctx, data),
    ),
  );

export const precheckGenerationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z
        .object({
          versionId: uuid,
          locale: docLocaleSchema,
          mode,
          employeeIds,
          values: z.record(uuid, fieldValuesSchema).optional(),
          shared: fieldValuesSchema.optional(),
        })
        .strict(),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await generate()).precheckGeneration(ctx, data),
    ),
  );

export const generateDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z
        .object({
          requestId: uuid,
          versionId: uuid,
          locale: docLocaleSchema,
          mode,
          employeeId: uuid,
          values: fieldValuesSchema.optional(),
          sign: signOptionsSchema.nullable().optional(),
          allowBlank: z.boolean().optional(),
        })
        .strict(),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await generate()).generateDocument(ctx, data),
    ),
  );

export const createGenerationJobFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z
        .object({
          versionId: uuid,
          locale: docLocaleSchema,
          mode,
          employeeIds,
          sign: signOptionsSchema.nullable().optional(),
        })
        .strict(),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await generate()).createGenerationJob(ctx, data),
    ),
  );

export const runGenerationChunkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z
        .object({
          jobId: uuid,
          items: z
            .array(z.object({ itemId: uuid, values: fieldValuesSchema.optional() }).strict())
            .min(1)
            .max(5),
          allowBlank: z.boolean().optional(),
        })
        .strict(),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await generate()).runGenerationChunk(ctx, data),
    ),
  );

export const cancelGenerationJobFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ jobId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await generate()).cancelGenerationJob(ctx, data.jobId),
    ),
  );

export const retryGenerationItemsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ jobId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "edit", async (ctx) =>
      (await generate()).retryGenerationItems(ctx, data.jobId),
    ),
  );

export const getGenerationJobFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ jobId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents"], "view", async (ctx) =>
      (await service()).getGenerationJob(ctx, data.jobId),
    ),
  );

export const listOpenGenerationJobsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, ["documents"], "view", async (ctx) =>
      (await service()).listOpenGenerationJobs(ctx),
    ),
  );

/** documents:view (sign rows) or records:view (both modes): RLS filters by mode. */
export const listGeneratedDocumentsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z
        .object({
          templateId: uuid.optional(),
          employeeId: uuid.optional(),
          jobId: uuid.optional(),
        })
        .strict(),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["documents", "records"], "view", async (ctx) =>
      (await service()).listGeneratedDocuments(ctx, data),
    ),
  );
