/**
 * Resend webhook endpoint (B4 design §6). A server route, not a server function: the CSRF
 * middleware only filters server functions, and the signature needs the raw body. The only
 * path outside Cloudflare Access (bypass application, see PENDIENTES-USUARIO.md).
 */
import { createFileRoute } from "@tanstack/react-router";

const notAllowed = () =>
  Response.json({ error: "method_not_allowed" }, { status: 405, headers: { Allow: "POST" } });

export const Route = createFileRoute("/api/webhooks/email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const [{ handleEmailWebhook }, { supabaseQueue }, { serverEnv }] = await Promise.all([
          import("@/server/email/webhook"),
          import("@/server/email/queue"),
          import("@/server/env"),
        ]);
        return handleEmailWebhook(request, {
          secret: serverEnv.emailWebhookSecret,
          // Built lazily: without the secret the handler answers 503 before touching the DB.
          queue: { recordEvent: (e) => supabaseQueue().recordEvent(e) },
        });
      },
      GET: notAllowed,
      PUT: notAllowed,
      PATCH: notAllowed,
      DELETE: notAllowed,
    },
  },
});
