/** B21 T3: own sessions in "Mi cuenta". All with authMiddleware; they act on the caller only. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import * as sessions from "@/server/auth/sessions";

export const listMySessionsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => sessions.listMySessions(context.session));

export const revokeMySessionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => sessions.revokeMySession(context.session, data.sessionId));

export const revokeOtherSessionsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => sessions.revokeOtherSessions(context.session));
