/** Mail automations and the own "mail me when a preboarding arrives" opt-in (B4 T6). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { withFilesContext } from "@/lib/files/server-fn";
import {
  AUTOMATION_TYPES,
  MAX_REMINDER_DAYS,
  MIN_REMINDER_DAYS,
} from "@/lib/email-automations/model";

const service = () => import("@/server/email/automations/service");

/** zod validation that answers 400 `invalid`. */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

const saveInput = z
  .object({
    type: z.enum(AUTOMATION_TYPES),
    enabled: z.boolean().optional(),
    template: z
      .union([
        z.object({ templateId: z.string().uuid() }).strict(),
        z.object({ sourceKey: z.string().regex(/^[a-z0-9_.-]{1,64}$/) }).strict(),
        z.null(),
      ])
      .optional(),
    sendHourLocal: z.number().int().min(0).max(23).optional(),
    reminderDays: z.number().int().min(MIN_REMINDER_DAYS).max(MAX_REMINDER_DAYS).optional(),
  })
  .strict();

/** Any member may call it; it returns only the parts the caller may see (rest null). */
export const getEmailAutomationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).getEmailAutomations(ctx),
    ),
  );

/** Owner/admin (checked in the service and again by `save_email_automation`). */
export const saveEmailAutomationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveInput))
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).saveEmailAutomation(ctx, data),
    ),
  );

export const setEmailSubscriptionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ enabled: z.boolean() }).strict()))
  .handler(({ data, context }) =>
    withFilesContext(context.session, ["onboarding"], "view", async (ctx) =>
      (await service()).setEmailSubscription(ctx, data.enabled),
    ),
  );
