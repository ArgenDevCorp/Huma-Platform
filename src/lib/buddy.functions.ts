/**
 * Onboarding buddy server functions (B13 part B). Guards run in `requireModule` with the
 * session that `authMiddleware` injected (403 before anything else); the RPCs check again.
 * Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  assignBuddyInput,
  buddySuggestionsInput,
  endBuddyInput,
  kitFileIdInput,
  saveKitInput,
} from "@/lib/buddy/schemas";
import { formDataValidator } from "@/lib/files/form-data";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/buddy/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withBuddy<T>(
  session: Session,
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/buddy/service"),
  ]);
  return run(service, await requireModule(session, ["onboarding"], level));
}

export const getBuddyOverviewFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withBuddy(context.session, "view", (s, c) => s.getBuddyOverview(c)));

export const assignBuddyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(assignBuddyInput))
  .handler(({ data, context }) =>
    withBuddy(context.session, "edit", (s, c) => s.assignBuddy(c, data)),
  );

export const endBuddyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(endBuddyInput))
  .handler(({ data, context }) =>
    withBuddy(context.session, "edit", (s, c) => s.endBuddy(c, data)),
  );

export const getBuddyKitFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withBuddy(context.session, "view", (s, c) => s.getBuddyKit(c)));

export const saveBuddyKitFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveKitInput))
  .handler(({ data, context }) =>
    withBuddy(context.session, "edit", (s, c) => s.saveBuddyKit(c, data)),
  );

/** FormData: `file` (any record file type). */
export const uploadBuddyKitFileFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(z.object({}), "required"))
  .handler(({ data, context }) =>
    withBuddy(context.session, "edit", (s, c) => s.uploadBuddyKitFile(c, { file: data.file })),
  );

export const removeBuddyKitFileFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(kitFileIdInput))
  .handler(({ data, context }) =>
    withBuddy(context.session, "edit", (s, c) => s.removeBuddyKitFile(c, data)),
  );

/** B20 decision 21: top 5 suggested buddies (onboarding:edit; the RPC checks again). */
export const getBuddySuggestionsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(buddySuggestionsInput))
  .handler(({ data, context }) =>
    withBuddy(context.session, "edit", (s, c) => s.getBuddySuggestions(c, data)),
  );
