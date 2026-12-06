/**
 * Public pulse server functions (`/p/$token`, B20). No `authMiddleware`: the token is the
 * credential. The global CSRF middleware still applies. The service-role client only lives in
 * `src/server/onboarding-pulses/public.ts`.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { resolvePulseInput, submitPulseInput } from "@/lib/onboarding-pulses/schemas";

const service = () => import("@/server/onboarding-pulses/public");
const ip = async () => (await import("@/server/request-ip")).clientIp();

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PulsePublicError } = await import("@/server/onboarding-pulses/errors");
    throw new PulsePublicError("invalid");
  };
}

export const resolvePulseFn = createServerFn({ method: "GET" })
  .validator(validate(resolvePulseInput))
  .handler(async ({ data }) => (await service()).resolvePulse(data.token, await ip()));

export const submitPulseFn = createServerFn({ method: "POST" })
  .validator(validate(submitPulseInput))
  .handler(async ({ data }) => (await service()).submitPulse(data.token, data.answers, await ip()));
