/**
 * Public approval server functions (`/r/$token`, B14 part B). No `authMiddleware`: the token is
 * the credential. Resolve is a GET without effects (link scanners may open it); deciding is a
 * POST and goes through the global CSRF middleware. The service-role client only lives in
 * `src/server/absence-requests/public.ts`.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { publicDecideInput, publicTokenInput } from "@/lib/absence-requests/schemas";

const service = () => import("@/server/absence-requests/public");
const ip = async () => (await import("@/server/request-ip")).clientIp();

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

export const resolveAbsenceActionFn = createServerFn({ method: "GET" })
  .validator(validate(publicTokenInput))
  .handler(async ({ data }) => (await service()).resolveAbsenceAction(data.token, await ip()));

export const decideAbsenceActionFn = createServerFn({ method: "POST" })
  .validator(validate(publicDecideInput))
  .handler(async ({ data }) => (await service()).decideAbsenceAction(data, await ip()));
