/**
 * B21 part B: start of the Google / Microsoft flow (POST server function, with CSRF) and the
 * user's linked identities (read-only in v1).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { startOAuth } from "@/server/auth/oauth";
import { listMyIdentities } from "@/server/auth/identities";
import { sendOwnPasswordSetup } from "@/server/auth/actions";

const name = z.string().trim().min(1).max(80);

export const startOAuthFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        provider: z.enum(["google", "microsoft"]),
        intent: z.enum(["login", "accept", "accept_portal", "test"]),
        inviteToken: z.string().max(200).optional(),
        firstName: name.optional(),
        lastName: name.optional(),
        redirect: z.string().max(2048).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => startOAuth(data));

export const listMyIdentitiesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => listMyIdentities(context.session.user.id));

export const sendOwnPasswordSetupFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => sendOwnPasswordSetup(context.session));
