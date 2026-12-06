import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  AUTH_LIMITS,
  CAPTCHA_AFTER_FAILURES,
  FAILURE_WINDOW_SECONDS,
  authSubjects,
  captchaRequired,
  checkCaptcha,
  consumeAuthLimit,
  edgeBurstAllowed,
  hashEmail,
  recordAuthFailure,
} from "./auth-limits";

type Call = { fn: string; args: Record<string, unknown> };

/** Fake service-role client: counts hits per bucket like private.rate_limits. */
function fakeDb() {
  const hits = new Map<string, number>();
  const calls: Call[] = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    const bucket = args.p_bucket as string;
    const max = args.p_max as number;
    if (fn === "consume_rate_limit") {
      const n = (hits.get(bucket) ?? 0) + 1;
      hits.set(bucket, n);
      return { data: n <= max, error: null };
    }
    return { data: (hits.get(bucket) ?? 0) < max, error: null };
  });
  return { client: { rpc } as unknown as SupabaseClient, calls };
}

describe("hashEmail / authSubjects", () => {
  it("normalizes the email and never exposes it", async () => {
    const a = await hashEmail(" Ana@Mail.com ", "k".repeat(32));
    expect(a).toBe(await hashEmail("ana@mail.com", "k".repeat(32)));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    const s = await authSubjects("1.2.3.4", "ana@mail.com", "k".repeat(32));
    expect(s.ip).toMatch(/^ip-[0-9a-f]{64}$/);
    expect(s.email).toMatch(/^em-[0-9a-f]{64}$/);
    expect(JSON.stringify(s)).not.toContain("ana");
    expect((await authSubjects(null, null)).email).toBeNull();
  });
});

describe("consumeAuthLimit", () => {
  it("counts per IP and per email and blocks over the strict limit", async () => {
    const { client, calls } = fakeDb();
    const subjects = await authSubjects("1.2.3.4", "ana@mail.com");
    const max = AUTH_LIMITS.login.email![0].max;
    for (let i = 0; i < max; i++) {
      expect(await consumeAuthLimit(client, "login", subjects)).toBe(true);
    }
    expect(await consumeAuthLimit(client, "login", subjects)).toBe(false);
    expect(calls.every((c) => (c.args.p_bucket as string).startsWith("pub:auth-login:"))).toBe(
      true,
    );
    // Another email from the same IP is still allowed.
    const other = await authSubjects("1.2.3.4", "bob@mail.com");
    expect(await consumeAuthLimit(client, "login", other)).toBe(true);
  });

  it("forgot password allows 3 requests per email per hour", async () => {
    const { client } = fakeDb();
    const results = [];
    for (let i = 0; i < 4; i++) {
      const subjects = await authSubjects(`10.0.0.${i}`, "ana@mail.com");
      results.push(await consumeAuthLimit(client, "forgot", subjects));
    }
    expect(results).toEqual([true, true, true, false]);
  });

  it("propagates RPC errors (callers fail closed)", async () => {
    const client = {
      rpc: vi.fn(async () => ({ data: null, error: { code: "PGRST" } })),
    } as unknown as SupabaseClient;
    await expect(
      consumeAuthLimit(client, "login", await authSubjects("1.2.3.4", "a@b.com")),
    ).rejects.toThrow("rate_limit_error");
  });
});

describe("failures and captcha threshold", () => {
  it("requires the captcha from the third attempt after two failures", async () => {
    const { client, calls } = fakeDb();
    const subjects = await authSubjects("1.2.3.4", "ana@mail.com");
    expect(CAPTCHA_AFTER_FAILURES).toBe(2);
    expect(await captchaRequired(client, "login", subjects)).toBe(false);
    await recordAuthFailure(client, "login", subjects);
    expect(await captchaRequired(client, "login", subjects)).toBe(false);
    await recordAuthFailure(client, "login", subjects);
    expect(await captchaRequired(client, "login", subjects)).toBe(true);
    const peek = calls.find((c) => c.fn === "peek_rate_limit")!;
    expect(peek.args).toMatchObject({
      p_max: CAPTCHA_AFTER_FAILURES,
      p_window_seconds: FAILURE_WINDOW_SECONDS,
    });
    expect(peek.args.p_bucket).toMatch(/^pub:auth-login-fail:900:ip-/);
  });

  it("failures by email from many IPs still trigger the captcha", async () => {
    const { client } = fakeDb();
    await recordAuthFailure(client, "login", await authSubjects("1.1.1.1", "ana@mail.com"));
    await recordAuthFailure(client, "login", await authSubjects("2.2.2.2", "ana@mail.com"));
    expect(
      await captchaRequired(client, "login", await authSubjects("3.3.3.3", "ana@mail.com")),
    ).toBe(true);
    expect(
      await captchaRequired(client, "login", await authSubjects("3.3.3.3", "bob@mail.com")),
    ).toBe(false);
  });

  it("forgot password always requires it", async () => {
    const { client, calls } = fakeDb();
    expect(await captchaRequired(client, "forgot", await authSubjects(null, "a@b.com"))).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("follows the per-scope policy of B21", async () => {
    const { client, calls } = fakeDb();
    const subjects = await authSubjects("4.4.4.4", "a@b.com");
    for (const scope of ["passkey", "oauth_start", "oauth_callback"] as const) {
      expect(await captchaRequired(client, scope, subjects)).toBe(false);
    }
    expect(await captchaRequired(client, "email_code_send", subjects)).toBe(true);
    expect(calls).toHaveLength(0);
    expect(await captchaRequired(client, "email_code_verify", subjects)).toBe(false);
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe("checkCaptcha", () => {
  const enabled = { status: "enabled" as const, siteKey: "k", secretKey: "s", test: false };

  it("lets the attempt through when Turnstile is not configured", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await checkCaptcha({ status: "unavailable" }, undefined, null)).toEqual({ ok: true });
    warn.mockRestore();
  });

  it("asks for the widget without a token and rejects a bad one", async () => {
    expect(await checkCaptcha(enabled, "", null)).toEqual({
      ok: false,
      code: "captcha_required",
    });
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: false })));
    expect(
      await checkCaptcha(enabled, "tok", "1.2.3.4", {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).toEqual({ ok: false, code: "captcha_invalid" });
  });

  it("accepts a valid token", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    expect(
      await checkCaptcha(enabled, "tok", null, { fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).toEqual({ ok: true });
  });
});

describe("edgeBurstAllowed", () => {
  it("is a no-op without the binding and fails open on errors", async () => {
    expect(await edgeBurstAllowed("k", undefined)).toBe(true);
    expect(await edgeBurstAllowed("k", {})).toBe(true);
    const broken = { AUTH_RATE_LIMITER: { limit: async () => Promise.reject(new Error("x")) } };
    expect(await edgeBurstAllowed("k", broken)).toBe(true);
  });

  it("uses the binding answer", async () => {
    const limit = vi.fn(async () => ({ success: false }));
    expect(await edgeBurstAllowed("login:ip-x", { AUTH_RATE_LIMITER: { limit } })).toBe(false);
    expect(limit).toHaveBeenCalledWith({ key: "login:ip-x" });
  });
});
