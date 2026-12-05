/**
 * SSR pages dehydrate per-user people data (roster, access) into the HTML and server
 * functions return it as JSON: no browser, proxy or CDN may store those responses.
 */
export const NO_STORE = "private, no-store";

/** Sets Cache-Control unless the handler chose one. Immutable headers are left alone. */
export function applyNoStore(response: Response): Response {
  if (response.headers.has("cache-control")) return response;
  try {
    response.headers.set("cache-control", NO_STORE);
  } catch {
    // Response.redirect() and similar have immutable headers; they carry no body to cache.
  }
  return response;
}
