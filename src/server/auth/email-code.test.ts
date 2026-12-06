import { describe, expect, it, vi } from "vitest";

vi.mock("../env", () => ({ serverEnv: { authMethods: ["password"] } }));
vi.mock("./guard", () => ({ guardAttempt: vi.fn(), failAttempt: vi.fn() }));
vi.mock("./sign-in", () => ({ finishSignIn: vi.fn() }));
vi.mock("./clients", () => ({ sessionOriginHeaders: () => ({}) }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));

import { requestEmailCode, verifyEmailCode, type EmailCodeDeps } from "./email-code";

function deps(over: Partial<EmailCodeDeps> = {}): EmailCodeDeps {
  return {
    methods: () => ["password", "email_code"],
    guard: vi.fn(async () => ({ ok: true as const, subjects: {} as never })),
    fail: vi.fn(async () => true),
    background: vi.fn(),
    sendOtp: vi.fn(async () => {}),
    verifyOtp: vi.fn(async () => ({ access_token: "a", refresh_token: "r" })),
    finish: vi.fn(async () => ({
      ok: true as const,
      home: "/dashboard" as const,
      session: {} as never,
    })),
    ...over,
  };
}

describe("requestEmailCode", () => {
  it("answers without waiting for Supabase", async () => {
    let release: () => void = () => {};
    const slow = new Promise<void>((r) => (release = r));
    const d = deps({ sendOtp: vi.fn(() => slow) });
    await expect(requestEmailCode("a@b.com", "t", d)).resolves.toEqual({ ok: true });
    expect(d.background).toHaveBeenCalledTimes(1);
    release();
  });
  it("is the same answer for unknown accounts (send errors are swallowed in background)", async () => {
    const d = deps({ sendOtp: vi.fn(async () => Promise.reject(new Error("x"))) });
    const p = requestEmailCode("nobody@b.com", "t", d);
    await expect(p).resolves.toEqual({ ok: true });
    // the rejected promise is handed to background, which owns the catch
    (d.background as ReturnType<typeof vi.fn>).mock.calls[0][0].catch(() => {});
  });
  it("applies limits and captcha", async () => {
    const d = deps({
      guard: vi.fn(async () => ({
        ok: false as const,
        error: "captcha_required" as const,
        captcha: true,
      })),
    });
    await expect(requestEmailCode("a@b.com", undefined, d)).resolves.toEqual({
      ok: false,
      error: "captcha_required",
      captcha: true,
    });
    expect(d.sendOtp).not.toHaveBeenCalled();
  });
  it("is disabled without email_code in AUTH_METHODS", async () => {
    const d = deps({ methods: () => ["password"] });
    await expect(requestEmailCode("a@b.com", "t", d)).resolves.toEqual({
      ok: false,
      error: "method_disabled",
    });
  });
});

describe("verifyEmailCode", () => {
  it("rejects a malformed code without calling Supabase", async () => {
    const d = deps();
    await expect(verifyEmailCode("a@b.com", "12ab56", undefined, d)).resolves.toEqual({
      ok: false,
      error: "invalid_code",
    });
    expect(d.guard).not.toHaveBeenCalled();
    expect(d.verifyOtp).not.toHaveBeenCalled();
  });
  it("counts failures", async () => {
    const d = deps({ verifyOtp: vi.fn(async () => null) });
    await expect(verifyEmailCode("a@b.com", "123456", undefined, d)).resolves.toEqual({
      ok: false,
      error: "invalid_code",
      captcha: true,
    });
    expect(d.fail).toHaveBeenCalledWith("email_code_verify", {});
  });
  it("ends in finishSignIn", async () => {
    const d = deps();
    await expect(verifyEmailCode("a@b.com", "123456", undefined, d)).resolves.toEqual({
      ok: true,
      home: "/dashboard",
    });
    expect(d.finish).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });
  });
  it("is disabled without email_code", async () => {
    const d = deps({ methods: () => ["password"] });
    await expect(verifyEmailCode("a@b.com", "123456", undefined, d)).resolves.toMatchObject({
      error: "method_disabled",
    });
  });
});
