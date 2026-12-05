import { describe, expect, it, vi } from "vitest";
import {
  TURNSTILE_TEST_SECRET_KEY,
  TURNSTILE_TEST_SITE_KEY,
  TURNSTILE_VERIFY_URL,
  resolveTurnstileConfig,
  verifyTurnstile,
} from "./turnstile";

describe("resolveTurnstileConfig", () => {
  it("uses the configured keys in any environment", () => {
    expect(resolveTurnstileConfig({ appEnv: "production", secretKey: "s", siteKey: "k" })).toEqual({
      status: "enabled",
      secretKey: "s",
      siteKey: "k",
      test: false,
    });
  });

  it("falls back to the official test keys only locally", () => {
    expect(
      resolveTurnstileConfig({ appEnv: "local", secretKey: undefined, siteKey: undefined }),
    ).toEqual({
      status: "enabled",
      secretKey: TURNSTILE_TEST_SECRET_KEY,
      siteKey: TURNSTILE_TEST_SITE_KEY,
      test: true,
    });
  });

  it.each(["staging", "production"] as const)("refuses in %s without both keys", (appEnv) => {
    expect(resolveTurnstileConfig({ appEnv, secretKey: undefined, siteKey: "k" })).toEqual({
      status: "unavailable",
    });
    expect(resolveTurnstileConfig({ appEnv, secretKey: "s", siteKey: undefined })).toEqual({
      status: "unavailable",
    });
  });

  it("does not mix a real secret with the test site key", () => {
    expect(resolveTurnstileConfig({ appEnv: "local", secretKey: "s", siteKey: undefined })).toEqual(
      { status: "unavailable" },
    );
  });
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("verifyTurnstile", () => {
  it("posts secret, token and ip and accepts success", async () => {
    const fetchImpl = vi.fn(async (_url: unknown, _init?: RequestInit) => json({ success: true }));
    const result = await verifyTurnstile("tok", {
      secretKey: "sec",
      remoteIp: "1.2.3.4",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: true });
    expect(fetchImpl.mock.calls[0][0]).toBe(TURNSTILE_VERIFY_URL);
    const body = fetchImpl.mock.calls[0][1]?.body as FormData;
    expect(body.get("secret")).toBe("sec");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("1.2.3.4");
  });

  it("rejects a missing or oversized token without calling Cloudflare", async () => {
    const fetchImpl = vi.fn();
    for (const token of ["", null, "x".repeat(3000)]) {
      expect(
        await verifyTurnstile(token, {
          secretKey: "s",
          fetchImpl: fetchImpl as unknown as typeof fetch,
        }),
      ).toEqual({ ok: false, code: "captcha_missing" });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ["success false", async () => json({ success: false })],
    ["http 500", async () => json({ success: true }, 500)],
    ["bad json", async () => new Response("nope")],
    [
      "network error",
      async () => {
        throw new Error("down");
      },
    ],
  ])("fails closed on %s", async (_name, impl) => {
    const result = await verifyTurnstile("tok", {
      secretKey: "s",
      fetchImpl: vi.fn(impl) as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: false, code: "captcha_invalid" });
  });

  it("fails closed on timeout", async () => {
    const fetchImpl = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const result = await verifyTurnstile("tok", {
      secretKey: "s",
      timeoutMs: 10,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({ ok: false, code: "captcha_invalid" });
  });
});
