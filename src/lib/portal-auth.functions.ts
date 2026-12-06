/**
 * Employee portal invitation (B14 part A): preview (GET, no side effects beyond the rate
 * limit) and acceptance (POST, global CSRF applies). No session required: the token is the
 * credential; only its hash reaches the database.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const service = () => import("@/server/auth/portal-accept");

const name = z.string().trim().min(1).max(100);

export const previewPortalInvitationFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ token: z.string().max(256) }).parse(d))
  .handler(async ({ data }) => (await service()).previewPortalInvitation(data.token));

export const acceptPortalInvitationFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        token: z.string().max(256),
        firstName: name,
        lastName: name,
        password: z.string().min(8).max(72),
        captchaToken: z.string().max(2048).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => (await service()).acceptPortalInvitation(data));
