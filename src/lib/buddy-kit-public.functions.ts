/**
 * Public buddy kit server functions (`/k/$token`, B13 decision 9). No `authMiddleware`: the
 * token is the credential. The global CSRF middleware still applies. The service-role client
 * only lives in `src/server/buddy/public.ts`.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { kitFileTokenInput, kitTokenInput } from "@/lib/buddy/schemas";

const service = () => import("@/server/buddy/public");
const ip = async () => (await import("@/server/request-ip")).clientIp();

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { FileError } = await import("@/server/files/errors");
    throw new FileError("invalid");
  };
}

export const resolveBuddyKitFn = createServerFn({ method: "GET" })
  .validator(validate(kitTokenInput))
  .handler(async ({ data }) => (await service()).resolveBuddyKit(data.token, await ip()));

/** POST: authorizes one file and returns a 60-second signed URL (never the file). */
export const buddyKitFileFn = createServerFn({ method: "POST" })
  .validator(validate(kitFileTokenInput))
  .handler(async ({ data }) =>
    (await service()).buddyKitFileUrl(data.token, data.fileId, await ip()),
  );
