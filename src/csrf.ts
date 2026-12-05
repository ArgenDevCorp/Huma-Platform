import { createCsrfMiddleware } from "@tanstack/react-start";

/**
 * Server functions are same-origin RPC endpoints. A custom `requestMiddleware`
 * list replaces Start's default CSRF guard, so it must be added back explicitly:
 * without it a cross-site form POST (simple request, no preflight) reaches
 * loginFn, logoutFn, acceptInvitationFn, etc. Requests are accepted only when
 * Sec-Fetch-Site is "same-origin" or, for older browsers, Origin/Referer match.
 */
export const csrfOptions = {
  filter: (ctx: { handlerType: string }) => ctx.handlerType === "serverFn",
} as const;

export const csrfMiddleware = createCsrfMiddleware(csrfOptions);
