/**
 * Public survey server functions (`/s/$token`, docs/B5-DESIGN.md §4.1). No `authMiddleware`:
 * the token is the credential. The global CSRF middleware still applies. The service-role
 * client only lives in `src/server/surveys/public.ts`.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { resolveSurveyInput, submitSurveyInput } from "@/lib/surveys/schemas";

const service = () => import("@/server/surveys/public");
const ip = async () => (await import("@/server/request-ip")).clientIp();

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { SurveyError } = await import("@/server/surveys/errors");
    throw new SurveyError("invalid");
  };
}

export const resolveSurveyFn = createServerFn({ method: "GET" })
  .validator(validate(resolveSurveyInput))
  .handler(async ({ data }) => (await service()).resolveSurvey(data.token, await ip()));

export const submitSurveyFn = createServerFn({ method: "POST" })
  .validator(validate(submitSurveyInput))
  .handler(async ({ data }) =>
    (await service()).submitSurvey(data.token, data.answers, await ip()),
  );
