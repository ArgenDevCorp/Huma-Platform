/** Org notifications persisted in the database (design 3.2, 4.4). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateFiles, withFilesContext } from "@/lib/files/server-fn";

const service = () => import("@/server/notifications/service");

/** Never 403 for a member: RLS returns nothing without the notification's module view. */
export const listOrgNotificationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).listOrgNotifications(ctx),
    ),
  );

export const markOrgNotificationsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator(
    validateFiles(
      z.object({
        ids: z.array(z.string().uuid()).min(1).max(100).optional(),
        action: z.enum(["read", "dismiss"]),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).markOrgNotifications(ctx, data),
    ),
  );
