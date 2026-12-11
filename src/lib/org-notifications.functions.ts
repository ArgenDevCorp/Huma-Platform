/** Org notifications persisted in the database (design 3.2, 4.4). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateFiles, withFilesContext } from "@/lib/files/server-fn";
import { NOTIFICATIONS_PAGE_MAX, NOTIFICATIONS_PAGE_SIZE } from "@/lib/notifications/page";

const service = () => import("@/server/notifications/service");

/** Never 403 for a member: RLS returns nothing without the notification's module view. */
export const listOrgNotificationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).listOrgNotifications(ctx),
    ),
  );

/** OPS-10: a page of the "Notificaciones" page (same visibility as the bell). */
export const listOrgNotificationsPageFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(
    validateFiles(
      z.object({
        cursor: z.string().max(120).nullish(),
        limit: z.number().int().min(1).max(NOTIFICATIONS_PAGE_MAX).default(NOTIFICATIONS_PAGE_SIZE),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).listOrgNotificationsPage(ctx, data),
    ),
  );

export const markOrgNotificationsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validateFiles(
      z.object({
        ids: z.array(z.guid()).min(1).max(100).optional(),
        action: z.enum(["read", "dismiss"]),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withFilesContext(context.session, "member", "view", async (ctx) =>
      (await service()).markOrgNotifications(ctx, data),
    ),
  );
