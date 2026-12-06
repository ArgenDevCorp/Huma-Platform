import { describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined, cleared: [] as string[] }));
vi.mock("@tanstack/react-start/server", () => ({
  getCookie: () => jar.value,
  setCookie: (_n: string, v: string) => {
    jar.value = v;
  },
  deleteCookie: (n: string, o: { path?: string }) => {
    jar.cleared.push(`${n}:${o.path}`);
  },
  getRequestUrl: () => new URL("http://localhost:3000/"),
}));

import { signCookieValue } from "./cookies";
import {
  codeChallengeS256,
  createCodeVerifier,
  OAUTH_COOKIE_PURPOSE,
  takeOAuthState,
  writeOAuthState,
  type OAuthState,
} from "./oauth-state";

const KEY = "k".repeat(32);
const state: OAuthState = {
  verifier: "v",
  provider: "google",
  intent: "login",
  redirect: "/dashboard",
  initiatorUserId: null,
  startedAt: 1,
};

describe("PKCE", () => {
  it("matches the RFC 7636 appendix B vector", async () => {
    expect(await codeChallengeS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
  it("creates 43-character base64url verifiers", () => {
    const v = createCodeVerifier();
    expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createCodeVerifier()).not.toBe(v);
  });
});

describe("huma-oauth cookie", () => {
  it("round-trips and is deleted on read, scoped to /auth/callback", async () => {
    await writeOAuthState(state, KEY);
    expect(await takeOAuthState(KEY)).toEqual(state);
    expect(jar.cleared).toContain("huma-oauth:/auth/callback");
  });
  it("rejects tampered, expired, absent or other-purpose values", async () => {
    await writeOAuthState(state, KEY);
    jar.value = `${jar.value}x`;
    expect(await takeOAuthState(KEY)).toBeNull();
    jar.value = await signCookieValue(OAUTH_COOKIE_PURPOSE, state, 600, KEY, Date.now() - 700_000);
    expect(await takeOAuthState(KEY)).toBeNull();
    jar.value = undefined;
    expect(await takeOAuthState(KEY)).toBeNull();
    jar.value = await signCookieValue("passkey-challenge:v1:", state, 600, KEY);
    expect(await takeOAuthState(KEY)).toBeNull();
  });
});
