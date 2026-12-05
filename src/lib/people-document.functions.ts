/**
 * Search by document number (blind index, docs/B10-ENCRYPTION.md §3). Exact match; needs
 * `records:edit` (403 otherwise). Kept apart from people.functions.ts so the server module
 * loads only inside the handler.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { authMiddleware } from "@/lib/auth.functions";

export const documentSearchInput = z.object({
  number: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[A-Za-z0-9.\-\s]+$/),
});

export const findEmployeesByDocumentFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(async (input: z.input<typeof documentSearchInput>) => {
    const parsed = documentSearchInput.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  })
  .handler(async ({ data, context }) => {
    const [{ requireModule }, { findEmployeesByDocument }] = await Promise.all([
      import("@/server/people/context"),
      import("@/server/people/document-search"),
    ]);
    const ctx = await requireModule(context.session, ["records"], "edit");
    return findEmployeesByDocument(ctx, data.number);
  });
