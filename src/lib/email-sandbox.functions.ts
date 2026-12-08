/** Org mail sandbox (test companies): setting and copies of simulated mails. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { withFilesContext } from "@/lib/files/server-fn";
import { MAX_SANDBOX_ALLOWLIST } from "@/lib/email-sandbox/model";

const service = () => import("@/server/email/sandbox/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { EmailTemplateError } = await import("@/server/email/templates/errors");
    throw new EmailTemplateError("invalid");
  };
}

/** Owner/admin (the service and the RPC check the role). */
export const getEmailSandboxFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).getEmailSandbox(ctx),
    ),
  );

/** Owner only (the service and the RPC check the role). */
export const setEmailSandboxFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z.object({
        enabled: z.boolean(),
        allowlist: z.array(z.string().trim().min(1).max(254)).max(MAX_SANDBOX_ALLOWLIST),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).setEmailSandbox(ctx, data),
    ),
  );

/** Audited (`email_outbox.sandbox_copy_viewed`): POST, fetched only when the copy opens. */
export const getEmailSandboxCopyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ id: z.string().uuid() })))
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).getEmailSandboxCopy(ctx, data.id),
    ),
  );
