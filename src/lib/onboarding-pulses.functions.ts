/**
 * Onboarding pulse server functions (B20 T4). Guards run in `requireModule` (403 before
 * anything else); the RPCs check again. Individual answers only with onboarding:edit, through
 * the audited RPC.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  pulseEmployeeInput,
  pulseSettingsPatch,
  pulseStatusInput,
  revokePulseInput,
} from "@/lib/onboarding-pulses/schemas";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/onboarding-pulses/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withPulses<T>(
  session: Session,
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/onboarding-pulses/service"),
  ]);
  return run(service, await requireModule(session, ["onboarding"], level));
}

export const getPulseSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withPulses(context.session, "view", (s, c) => s.getPulseSettings(c)));

export const savePulseSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(pulseSettingsPatch))
  .handler(({ data, context }) =>
    withPulses(context.session, "edit", (s, c) => s.savePulseSettings(c, data)),
  );

export const getPulseStatusFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(pulseStatusInput))
  .handler(({ data, context }) =>
    withPulses(context.session, "view", (s, c) => s.getPulseStatus(c, data.employeeId)),
  );

/** Audited (`onboarding_pulse.responses_viewed`): call it when the panel opens, not on load. */
export const getPulseResponsesFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(pulseEmployeeInput))
  .handler(({ data, context }) =>
    withPulses(context.session, "edit", (s, c) => s.getPulseResponses(c, data.employeeId)),
  );

export const revokePulseFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(revokePulseInput))
  .handler(({ data, context }) =>
    withPulses(context.session, "edit", (s, c) => s.revokePulse(c, data.invitationId)),
  );
