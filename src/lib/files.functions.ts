/**
 * Records files server functions (design 3.2). Same structure as `people.functions.ts`: the
 * module guard runs in `requireModule` before any validation or storage call, and server
 * modules load inside handlers so nothing under src/server reaches the client bundle.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { DOC_CATEGORY_SLUGS } from "@/lib/doc-categories";
import { formDataValidator } from "@/lib/files/form-data";
import { validateFiles, withFilesContext } from "@/lib/files/server-fn";

const uuid = z.string().uuid();

const fileService = () => import("@/server/files/service");

export const listEmployeeFilesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateFiles(z.object({ employeeId: uuid })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["records"], "view", async (ctx) =>
      (await fileService()).listEmployeeFiles(ctx, data.employeeId),
    ),
  );

const uploadEmployeeFileFields = z
  .object({
    employeeId: uuid,
    name: z.string().trim().min(1).max(200),
    category: z.enum(DOC_CATEGORY_SLUGS).optional(),
    folderId: uuid.optional(),
  })
  .refine((d) => (d.category === undefined) !== (d.folderId === undefined), {
    message: "exactly one of category or folderId",
  });

/** FormData: `employeeId`, `name`, `category` (slug) or `folderId`, `file`. */
export const uploadEmployeeFileFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(uploadEmployeeFileFields, "required"))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["records", "payroll"], "edit", async (ctx) =>
      (await fileService()).uploadEmployeeFile(ctx, data),
    ),
  );

export const createEmployeeFolderFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateFiles(z.object({ employeeId: uuid, name: z.string().trim().min(1).max(60) })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["records"], "edit", async (ctx) =>
      (await fileService()).createEmployeeFolder(ctx, data),
    ),
  );

/**
 * POST because it writes an audit row. The URL is short-lived (60 s), on the Supabase origin,
 * and must not be cached or stored by the client (call it from a mutation).
 */
export const getFileDownloadUrlFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validateFiles(
      z.object({
        kind: z.enum([
          "employee_file",
          "document_recipient",
          "signature_evidence",
          "signature_offline",
        ]),
        id: uuid,
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await fileService()).getFileDownloadUrl(ctx, data),
    ),
  );
