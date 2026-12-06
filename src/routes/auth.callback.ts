/**
 * B21 T6: OAuth callback (Google / Microsoft through Supabase Auth). A GET server route, not a
 * server function: the browser arrives here by a top-level redirect. The answer is a 303 with
 * a relative Location built by hand (`Response.redirect` freezes the headers and the security
 * headers could not be added). `/auth/*` already sends `Referrer-Policy: no-referrer`, so the
 * `code` does not leak by Referer.
 */
import { createFileRoute } from "@tanstack/react-router";

const notAllowed = () =>
  Response.json({ error: "method_not_allowed" }, { status: 405, headers: { Allow: "GET" } });

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleOAuthCallback } = await import("@/server/auth/oauth");
        const { defaultCallbackDeps } = await import("@/server/auth/oauth-deps");
        let location: string;
        try {
          location = await handleOAuthCallback(new URL(request.url), defaultCallbackDeps());
        } catch {
          console.error("auth.oauth.callback_error");
          location = "/login?error=sso_failed";
        }
        return new Response(null, {
          status: 303,
          headers: { Location: location, "Cache-Control": "no-store" },
        });
      },
      POST: notAllowed,
      PUT: notAllowed,
      PATCH: notAllowed,
      DELETE: notAllowed,
    },
  },
});
