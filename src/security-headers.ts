import { createMiddleware } from "@tanstack/react-start";

/**
 * Security headers for every response (B10 A2). The CSP carries a per-request nonce that the
 * router puts on every SSR script and style tag (see `src/router.tsx`).
 *
 * The CSP starts as Report-Only (B10 A, decision 1): two weeks on staging, then flip
 * `CSP_ENFORCE` to true.
 */
export const CSP_ENFORCE = false;

/** Pages whose URL carries a secret token must not leak it through Referer. */
const TOKEN_PATH = /^\/(preboarding|s|sign|k|r|p|auth|careers\/confirm)(\/|$)/;

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // Google Fonts stylesheet; inline style attributes are still common in the UI.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    // B15: pdf.js and the split worker are served from the app origin.
    "worker-src 'self'",
    // Turnstile renders its challenge in an iframe from this origin.
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function securityHeaders(pathname: string, nonce: string): Record<string, string> {
  return {
    [CSP_ENFORCE ? "content-security-policy" : "content-security-policy-report-only"]:
      buildCsp(nonce),
    "strict-transport-security": "max-age=31536000",
    "x-content-type-options": "nosniff",
    "referrer-policy": TOKEN_PATH.test(pathname)
      ? "no-referrer"
      : "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "x-frame-options": "DENY",
    "cross-origin-opener-policy": "same-origin",
  };
}

/** Sets the headers the handler did not set. Immutable headers (redirects) are left alone. */
export function applySecurityHeaders(response: Response, pathname: string, nonce: string) {
  for (const [name, value] of Object.entries(securityHeaders(pathname, nonce))) {
    if (response.headers.has(name)) continue;
    try {
      response.headers.set(name, value);
    } catch {
      return response;
    }
  }
  return response;
}

export const securityHeadersMiddleware = createMiddleware().server(async ({ request, next }) => {
  const cspNonce = createNonce();
  const result = await next({ context: { cspNonce } });
  applySecurityHeaders(
    result instanceof Response ? result : result.response,
    new URL(request.url).pathname,
    cspNonce,
  );
  return result;
});
