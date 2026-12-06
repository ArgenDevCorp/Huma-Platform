import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  methods: ["password", "passkey"] as string[],
  cookie: null as unknown,
  rest: vi.fn(),
  finish: vi.fn(),
  guard: vi.fn(),
  fail: vi.fn(),
  mfa: vi.fn(),
  written: [] as unknown[],
}));

vi.mock("../env", () => ({
  serverEnv: {
    get authMethods() {
      return state.methods;
    },
    linkSigningSecret: "s".repeat(40),
  },
}));
vi.mock("../supabase", () => ({ createAdminClient: vi.fn() }));
vi.mock("./audit", () => ({ writeAudit: vi.fn(async () => undefined) }));
vi.mock("./auth-rest", () => ({ authRest: state.rest }));
vi.mock("./cookies", () => ({
  clearCookie: vi.fn(),
  readSignedCookie: vi.fn(async () => state.cookie),
  writeSignedCookie: vi.fn(async (_n: string, _p: string, data: unknown) => {
    state.written.push(data);
  }),
}));
vi.mock("./guard", () => ({ guardAttempt: state.guard, failAttempt: state.fail }));
vi.mock("./mfa", () => ({
  getMfaState: state.mfa,
  tokenAal: (token: string) => (token.includes("aal2") ? "aal2" : "aal1"),
}));
vi.mock("./sign-in", () => ({ finishSignIn: state.finish }));
vi.mock("./security-mail", () => ({ enqueuePasskeyAdded: vi.fn(async () => undefined) }));
vi.mock("./clients", () => ({ sessionOriginHeaders: () => ({}) }));

import {
  isRecentEnough,
  latestAuthTime,
  loginOptions,
  loginVerify,
  mapPasskeyError,
  registerOptions,
} from "./passkeys";
import type { Session } from "./session";

const CHALLENGE = "11111111-1111-4111-8111-111111111111";

function jwt(payload: object, tag = ""): string {
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `h.${body}.${tag}`;
}

function session(token: string): Session {
  return {
    user: { id: "u1", email: "a@b.com" },
    profile: null,
    memberships: [],
    employeeAccounts: [],
    activeOrganizationId: null,
    accessToken: token,
  };
}

beforeEach(() => {
  state.methods = ["password", "passkey"];
  state.cookie = null;
  state.written = [];
  state.rest.mockReset();
  state.finish.mockReset();
  state.fail.mockReset();
  state.guard.mockReset().mockResolvedValue({ ok: true, subjects: { ip: "ip-x", email: null } });
  state.mfa.mockReset().mockResolvedValue({ factorId: null });
});

describe("pure helpers", () => {
  it("maps Supabase errors, unknown ones to invalid / failed", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(mapPasskeyError("webauthn_challenge_expired", "login")).toBe("expired");
    expect(mapPasskeyError("webauthn_credential_exists", "register")).toBe("already_registered");
    expect(mapPasskeyError("too_many_passkeys", "register")).toBe("limit");
    expect(mapPasskeyError("something_new", "login")).toBe("invalid");
    expect(mapPasskeyError(null, "register")).toBe("failed");
  });

  it("reads the newest amr timestamp", () => {
    expect(
      latestAuthTime(
        jwt({
          amr: [
            { method: "password", timestamp: 100 },
            { method: "totp", timestamp: 300 },
          ],
        }),
      ),
    ).toBe(300);
    expect(latestAuthTime(jwt({}))).toBeNull();
    expect(latestAuthTime("garbage")).toBeNull();
  });

  it("requires a recent sign-in in every case, plus aal2 with TOTP", () => {
    const now = 10_000;
    expect(isRecentEnough({ latestAuth: now - 60, aal: "aal1", hasTotp: false, now })).toBe(true);
    expect(isRecentEnough({ latestAuth: now - 601, aal: "aal1", hasTotp: false, now })).toBe(false);
    // An aal2 session from long ago is not enough.
    expect(isRecentEnough({ latestAuth: now - 86_400, aal: "aal2", hasTotp: true, now })).toBe(
      false,
    );
    expect(isRecentEnough({ latestAuth: now - 60, aal: "aal1", hasTotp: true, now })).toBe(false);
    expect(isRecentEnough({ latestAuth: now - 60, aal: "aal2", hasTotp: true, now })).toBe(true);
    expect(isRecentEnough({ latestAuth: null, aal: "aal2", hasTotp: false, now })).toBe(false);
  });
});

describe("sign-in", () => {
  it("is rejected when AUTH_METHODS does not include passkey", async () => {
    state.methods = ["password"];
    expect(await loginOptions()).toEqual({ ok: false, error: "method_disabled", captcha: false });
    expect(state.rest).not.toHaveBeenCalled();
  });

  it("requests options without a bearer and stores the challenge in the cookie", async () => {
    state.rest.mockResolvedValue({
      ok: true,
      status: 200,
      data: { challenge_id: CHALLENGE, options: { challenge: "abc" }, expires_at: 1 },
    });
    const result = await loginOptions();
    expect(result).toEqual({ ok: true, options: { challenge: "abc" }, challengeId: CHALLENGE });
    const [, path, options] = state.rest.mock.calls[0];
    expect(path).toBe("/passkeys/authentication/options");
    expect(options.bearer).toBeUndefined();
    expect(state.written).toEqual([{ challengeId: CHALLENGE, kind: "login" }]);
  });

  it("rejects a verify without the cookie or with another challenge", async () => {
    expect(await loginVerify(CHALLENGE, {})).toMatchObject({ ok: false, error: "invalid" });
    state.cookie = { challengeId: "22222222-2222-4222-8222-222222222222", kind: "login" };
    expect(await loginVerify(CHALLENGE, {})).toMatchObject({ ok: false, error: "invalid" });
    state.cookie = { challengeId: CHALLENGE, kind: "register", userId: "u1" };
    expect(await loginVerify(CHALLENGE, {})).toMatchObject({ ok: false, error: "invalid" });
    expect(state.rest).not.toHaveBeenCalled();
    expect(state.fail).toHaveBeenCalledTimes(3);
  });

  it("ends in finishSignIn with method passkey", async () => {
    state.cookie = { challengeId: CHALLENGE, kind: "login" };
    state.rest.mockResolvedValue({
      ok: true,
      status: 200,
      data: { access_token: "at", refresh_token: "rt", expires_in: 3600 },
    });
    state.finish.mockResolvedValue({ ok: true, home: "/dashboard" });
    expect(await loginVerify(CHALLENGE, { id: "x" })).toEqual({ ok: true, home: "/dashboard" });
    expect(state.finish).toHaveBeenCalledWith(
      { access_token: "at", refresh_token: "rt", expires_in: 3600 },
      { method: "passkey" },
    );
  });

  it("maps an unknown Supabase error to invalid and counts a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.cookie = { challengeId: CHALLENGE, kind: "login" };
    state.rest.mockResolvedValue({ ok: false, status: 500, code: null });
    expect(await loginVerify(CHALLENGE, {})).toMatchObject({ ok: false, error: "invalid" });
    expect(state.fail).toHaveBeenCalledTimes(1);
  });

  it("answers no_access when finishSignIn does", async () => {
    state.cookie = { challengeId: CHALLENGE, kind: "login" };
    state.rest.mockResolvedValue({
      ok: true,
      status: 200,
      data: { access_token: "at", refresh_token: "rt" },
    });
    state.finish.mockResolvedValue({ ok: false, error: "no_access" });
    expect(await loginVerify(CHALLENGE, {})).toMatchObject({ ok: false, error: "no_access" });
  });
});

describe("registration", () => {
  it("needs a recent session", async () => {
    const old = Math.floor(Date.now() / 1000) - 3_600;
    expect(
      await registerOptions(session(jwt({ amr: [{ method: "password", timestamp: old }] }))),
    ).toEqual({ ok: false, error: "reauth_required" });
    // aal2 with TOTP but an old amr: still not enough.
    state.mfa.mockResolvedValue({ factorId: "f1" });
    expect(
      await registerOptions(session(jwt({ amr: [{ method: "totp", timestamp: old }] }, "aal2"))),
    ).toEqual({ ok: false, error: "reauth_required" });
    expect(state.rest).not.toHaveBeenCalled();
  });

  it("sends the user's bearer and binds the challenge to the user", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = jwt({ amr: [{ method: "password", timestamp: now - 10 }] });
    state.rest.mockResolvedValue({
      ok: true,
      status: 200,
      data: { challenge_id: CHALLENGE, options: { challenge: "c" }, expires_at: 1 },
    });
    expect(await registerOptions(session(token))).toMatchObject({ ok: true });
    expect(state.rest.mock.calls[0][2].bearer).toBe(token);
    expect(state.written).toEqual([{ challengeId: CHALLENGE, kind: "register", userId: "u1" }]);
  });

  it("is rejected when AUTH_METHODS does not include passkey", async () => {
    state.methods = ["password"];
    expect(await registerOptions(session("x"))).toEqual({ ok: false, error: "method_disabled" });
  });
});
