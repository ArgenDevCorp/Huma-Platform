/**
 * Post-login redirect targets come from the query string, so they are untrusted.
 * Only same-origin, relative paths are accepted; anything else falls back.
 */
export function safeRedirect(target: unknown, fallback = "/dashboard"): string {
  if (typeof target !== "string" || target.length === 0 || target.length > 2048) return fallback;
  // Must be an absolute path on this origin: "/x", never "//host", "/\host" or "http:".
  if (!target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) {
    return fallback;
  }
  // Reject control characters and backslashes anywhere (browsers normalise "\" to "/").
  for (let i = 0; i < target.length; i++) {
    const code = target.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x5c) return fallback;
  }
  try {
    const url = new URL(target, "http://huma.invalid");
    if (url.origin !== "http://huma.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
