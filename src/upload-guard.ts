/**
 * Request-size guard for multipart server-function calls (design 3.5). Start's server-function
 * handler buffers the body with `request.formData()` before any function middleware runs, so
 * the bound has to live in a request middleware. Bodies without Content-Length (chunked) are
 * refused, since their size is unknown until read.
 *
 * The response body is the bare error code: the server-function client turns a non-OK
 * text response into `new Error(body)`, which `fileErrorCode()` reads.
 */
import { MAX_UPLOAD_REQUEST_BYTES } from "./lib/files/limits";

export function uploadSizeRejection(
  method: string,
  contentType: string | null,
  contentLength: string | null,
  limit = MAX_UPLOAD_REQUEST_BYTES,
): Response | null {
  if (method !== "POST") return null;
  if (!/^\s*multipart\/form-data/i.test(contentType ?? "")) return null;
  const text = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" };
  if (contentLength === null || !/^\d+$/.test(contentLength.trim())) {
    return new Response("too_large", { status: 411, headers: text });
  }
  if (Number(contentLength) > limit) {
    return new Response("too_large", { status: 413, headers: text });
  }
  return null;
}
