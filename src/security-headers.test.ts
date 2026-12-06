import { describe, expect, it } from "vitest";
import { applySecurityHeaders, buildCsp, createNonce } from "./security-headers";

const EXPECTED = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
};

function check(response: Response, referrer: string, nonce: string) {
  for (const [name, value] of Object.entries(EXPECTED)) {
    expect(response.headers.get(name)).toBe(value);
  }
  expect(response.headers.get("referrer-policy")).toBe(referrer);
  expect(response.headers.get("content-security-policy")).toBeNull();
  const csp = response.headers.get("content-security-policy-report-only") ?? "";
  expect(csp).toBe(buildCsp(nonce));
  expect(csp).toContain(`'nonce-${nonce}'`);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("frame-src https://challenges.cloudflare.com");
  expect(csp).toContain("worker-src 'self'");
}

describe("security headers", () => {
  it("are set on an HTML page response", () => {
    const res = new Response("<html></html>", { headers: { "content-type": "text/html" } });
    check(applySecurityHeaders(res, "/dashboard", "abc"), "strict-origin-when-cross-origin", "abc");
  });

  it("are set on a server function response", () => {
    const res = Response.json({ ok: true });
    check(
      applySecurityHeaders(res, "/_serverFn/xyz", "n1"),
      "strict-origin-when-cross-origin",
      "n1",
    );
  });

  it("use no-referrer on token pages", () => {
    for (const path of [
      "/preboarding/tok",
      "/s/tok",
      "/k/tok",
      "/r/tok",
      "/p/tok",
      "/auth/accept-invite",
      "/auth",
    ]) {
      const res = applySecurityHeaders(new Response("x"), path, "n");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    }
    const res = applySecurityHeaders(new Response("x"), "/settings", "n");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("keep headers the handler set and tolerate immutable responses", () => {
    const res = new Response("x", { headers: { "x-frame-options": "SAMEORIGIN" } });
    expect(applySecurityHeaders(res, "/", "n").headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(() =>
      applySecurityHeaders(Response.redirect("https://a.test/"), "/", "n"),
    ).not.toThrow();
  });

  it("generate a fresh 128-bit nonce per call", () => {
    const a = createNonce();
    expect(atob(a)).toHaveLength(16);
    expect(createNonce()).not.toBe(a);
  });
});
