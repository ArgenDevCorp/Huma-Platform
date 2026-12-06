/**
 * Onboarding health server functions (B20 T7). Guards in `requireModule` (403 first); the RPCs
 * check again and hide the signal without onboarding:edit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";
import type { AppModule } from "@/lib/people/types";

type Service = typeof import("@/server/onboarding-health/service");

const healthInput = z.object({ departmentId: z.string().uuid().optional() });
const digestInput = z.object({ enabled: z.boolean() });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const participationInput = z.object({ from: isoDate, to: isoDate });

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withHealth<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/onboarding-health/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const getOnboardingHealthFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(healthInput))
  .handler(({ data, context }) =>
    withHealth(context.session, ["onboarding"], "view", (s, c) =>
      s.getOnboardingHealth(c, data.departmentId),
    ),
  );

export const getDigestSubscriptionFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withHealth(context.session, ["onboarding"], "view", (s, c) => s.getDigestStatus(c)),
  );

/**
 * Active membership only: the RPC decides (subscribing needs onboarding:edit, unsubscribing only
 * an active membership, so someone who lost the permission can leave).
 */
export const setDigestSubscriptionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(digestInput))
  .handler(({ data, context }) =>
    withHealth(context.session, "member", "view", (s, c) =>
      s.setDigestSubscription(c, data.enabled),
    ),
  );

export const getPulseParticipationFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(participationInput))
  .handler(({ data, context }) =>
    withHealth(context.session, ["onboarding", "analytics"], "view", (s, c) =>
      s.getPulseParticipation(c, data.from, data.to),
    ),
  );
