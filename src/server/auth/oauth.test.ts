import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  methods: ["password", "google", "microsoft"] as string[],
  state: null as Record<string, unknown> | null,
  written: null as Record<string, unknown> | null,
  rest: vi.fn(),
  session: null as Record<string, unknown> | null,
  user: null as Record<string, unknown> | null,
  signOut: vi.fn(async () => ({ error: null })),
  deleteUser: vi.fn(async () => ({ error: null })),
  createUser: vi.fn(),
  updateUserById: vi.fn(async () => ({ error: null })),
  finish: vi.fn(),
  claim: vi.fn(),
  invitation: null as Record<string, unknown> | null,
  reset: vi.fn(async () => true),
  writeTokens: vi.fn(),
  clearAuth: vi.fn(),
  writeActiveOrg: vi.fn(),
  oldToken: "old-at" as string | undefined,
  current: null as Record<string, unknown> | null,
  logs: [] as string[],
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequestUrl: () => new URL("http://owner.localhost:8080/x"),
}));
vi.mock("../env", () => ({
  serverEnv: {
    get authMethods() {
      return s.methods;
    },
    supabaseUrl: "http://sb.local",
    appUrl: undefined,
    linkSigningSecret: "k".repeat(32),
  },
}));
vi.mock("../request-ip", () => ({ clientIp: () => "203.0.113.1" }));
vi.mock("../links", () => ({ hashLinkToken: async (t: string) => `h:${t}` }));
vi.mock("./guard", () => ({
  guardAttempt: async () => ({ ok: true, subjects: {} }),
  failAttempt: async () => false,
}));
vi.mock("./oauth-state", async (orig) => ({
  ...(await orig<typeof import("./oauth-state")>()),
  takeOAuthState: async () => s.state,
  writeOAuthState: async (st: Record<string, unknown>) => {
    s.written = st;
  },
}));
vi.mock("./auth-rest", () => ({ authRest: s.rest }));
vi.mock("./clients", () => ({ sessionOriginHeaders: () => ({}) }));
vi.mock("./session", () => ({
  loadSessionReadOnly: async () => s.session,
  getSession: async () => s.current,
}));
vi.mock("../supabase", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        getUserById: async (id: string) =>
          id === "ph1"
            ? { data: { user: { id, app_metadata: { huma_placeholder: true } } }, error: null }
            : { data: { user: s.user }, error: null },
        signOut: s.signOut,
        deleteUser: s.deleteUser,
        createUser: s.createUser,
        updateUserById: s.updateUserById,
      },
    },
    from: () => ({
      select: () => ({ eq: async () => ({ count: 0 }) }),
    }),
    rpc: async () => ({ data: null, error: null }),
  }),
}));
vi.mock("./actions", () => ({
  findPendingInvitation: async () => s.invitation,
  findPendingInvitationById: async () => s.invitation,
  claimInvitationForUser: s.claim,
}));
vi.mock("./cookies", () => ({
  readTokens: () => ({ accessToken: s.oldToken }),
  writeActiveOrg: s.writeActiveOrg,
  writePortalOrg: vi.fn(),
  writeTokens: s.writeTokens,
  clearAuthCookies: s.clearAuth,
}));
vi.mock("./credential-reset", () => ({
  resetCredentialsAfterLink: s.reset,
  resetPending: (m: Record<string, unknown> | undefined) =>
    m?.huma_credentials_reset_pending === true,
}));
vi.mock("./mfa", () => ({ getMfaState: async () => ({ step: "ok" }) }));
vi.mock("./sign-in", () => ({ finishSignIn: s.finish }));
vi.mock("./portal-accept", () => ({
  PORTAL_TOKEN: /^[A-Za-z0-9_-]{43}$/,
  portalLinkIssued: async () => true,
}));

import { buildAuthorizeUrl, handleOAuthCallback, startOAuth } from "./oauth";

const NOW = Date.now();
const baseState = (over: Record<string, unknown> = {}) => ({
  verifier: "ver",
  provider: "google",
  intent: "login",
  redirect: "/dashboard/calendar",
  initiatorUserId: null,
  startedAt: NOW,
  ...over,
});
const identity = (createdAt: string) => ({
  provider: "google",
  identity_id: "gid-1",
  id: "sub-1",
  created_at: createdAt,
  last_sign_in_at: new Date(NOW + 1000).toISOString(),
  identity_data: { sub: "sub-1", email: "ana@acme.com", email_verified: true },
});
const cb = (q: string) =>
  handleOAuthCallback(new URL(`http://owner.localhost:8080/auth/callback?${q}`));

describe("authorize URL", () => {
  it("maps microsoft to azure and adds PKCE", () => {
    const url = new URL(
      buildAuthorizeUrl({
        supabaseUrl: "http://sb.local",
        provider: "microsoft",
        redirectTo: "http://x/auth/callback",
        codeChallenge: "ch",
      }),
    );
    expect(url.pathname).toBe("/auth/v1/authorize");
    expect(url.searchParams.get("provider")).toBe("azure");
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
    expect(url.searchParams.get("prompt")).toBeNull();
  });
});

describe("startOAuth", () => {
  beforeEach(() => {
    s.methods = ["password", "google", "microsoft"];
    s.current = null;
    s.written = null;
  });
  it("rejects a method outside AUTH_METHODS", async () => {
    s.methods = ["password"];
    expect(await startOAuth({ provider: "google", intent: "login" })).toEqual({
      ok: false,
      error: "method_disabled",
    });
  });
  it("sanitizes an external redirect and uses the request origin locally", async () => {
    const r = await startOAuth({ provider: "google", intent: "login", redirect: "//evil.com" });
    expect(r.ok).toBe(true);
    expect(s.written?.redirect).toBe("/dashboard");
    if (r.ok) {
      expect(new URL(r.url).searchParams.get("redirect_to")).toBe(
        "http://owner.localhost:8080/auth/callback",
      );
    }
  });
  it("accept: keeps the invitation id (never the token) and pre-creates the user", async () => {
    s.invitation = { id: "inv1", email: "ana@acme.com" };
    s.createUser.mockResolvedValueOnce({ data: { user: { id: "ph1" } }, error: null });
    const r = await startOAuth({
      provider: "google",
      intent: "accept",
      inviteToken: "t".repeat(43),
    });
    expect(r.ok).toBe(true);
    expect(s.written?.invitationId).toBe("inv1");
    expect(JSON.stringify(s.written)).not.toContain("t".repeat(43));
    expect(s.written?.placeholderUserId).toBe("ph1");
    expect(s.createUser.mock.calls[0][0]).toMatchObject({
      app_metadata: { huma_placeholder: true },
    });
  });
  it("accept: email_exists goes on without a placeholder", async () => {
    s.invitation = { id: "inv1", email: "ana@acme.com" };
    s.createUser.mockResolvedValueOnce({ data: { user: null }, error: { code: "email_exists" } });
    const r = await startOAuth({
      provider: "google",
      intent: "accept",
      inviteToken: "t".repeat(43),
    });
    expect(r.ok).toBe(true);
    expect(s.written?.placeholderUserId).toBeUndefined();
  });
  it("accept with a session of another email → email_mismatch", async () => {
    s.invitation = { id: "inv1", email: "ana@acme.com" };
    s.current = { user: { id: "u9", email: "otro@acme.com" }, memberships: [] };
    expect(
      await startOAuth({ provider: "google", intent: "accept", inviteToken: "t".repeat(43) }),
    ).toEqual({ ok: false, error: "email_mismatch" });
  });
});

describe("handleOAuthCallback", () => {
  beforeEach(() => {
    s.methods = ["password", "google", "microsoft"];
    s.state = baseState();
    s.rest.mockReset();
    s.rest.mockResolvedValue({
      ok: true,
      data: { access_token: "new-at", refresh_token: "new-rt", provider_token: "PT-SECRET" },
    });
    s.session = { user: { id: "u1", email: "ana@acme.com" } };
    s.user = {
      id: "u1",
      email: "ana@acme.com",
      created_at: "2026-01-01T00:00:00Z",
      app_metadata: { huma_identities_acked: ["gid-1"] },
      identities: [identity("2026-02-01T00:00:00Z")],
    };
    s.finish.mockReset();
    s.finish.mockResolvedValue({
      ok: true,
      home: "/dashboard",
      session: { activeOrganizationId: "o1" },
    });
    s.signOut.mockClear();
    s.deleteUser.mockClear();
    s.updateUserById.mockClear();
    s.reset.mockReset();
    s.reset.mockResolvedValue(true);
    s.claim.mockReset();
    s.writeTokens.mockClear();
    s.clearAuth.mockClear();
    s.invitation = null;
  });

  it("without the state cookie → sso_failed, no exchange", async () => {
    s.state = null;
    expect(await cb("code=abc")).toBe("/login?error=sso_failed");
    expect(s.rest).not.toHaveBeenCalled();
  });
  it("without code or error → sso_failed", async () => {
    expect(await cb("")).toBe("/login?error=sso_failed");
  });
  it("signup_disabled → sso_no_account", async () => {
    expect(await cb("error=access_denied&error_code=signup_disabled")).toBe(
      "/login?error=sso_no_account",
    );
  });
  it("login: exchanges with the verifier, finishes with the method and goes to the target", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => {
      s.logs.push(a.join(" "));
    });
    expect(await cb("code=abc")).toBe("/dashboard/calendar");
    expect(s.rest).toHaveBeenCalledWith(
      "POST",
      "/token?grant_type=pkce",
      expect.objectContaining({ body: { auth_code: "abc", code_verifier: "ver" } }),
    );
    expect(s.finish).toHaveBeenCalledWith(
      { access_token: "new-at", refresh_token: "new-rt" },
      { method: "google" },
    );
    expect(JSON.stringify(s.finish.mock.calls)).not.toContain("PT-SECRET");
    expect(s.logs.join()).not.toContain("PT-SECRET");
    expect(s.reset).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it("a missing step goes through /login", async () => {
    const r = await handleOAuthCallback(new URL("http://x/auth/callback?code=abc"), {
      accessStep: async () => "challenge",
    });
    expect(r).toBe("/login?redirect=%2Fdashboard%2Fcalendar");
  });
  it("decision 21 bis: identity linked in this flow to an older user resets credentials", async () => {
    s.user = { ...s.user, identities: [identity(new Date(NOW + 500).toISOString())] };
    expect(await cb("code=abc")).toBe("/dashboard/account?notice=credentials_reset");
    expect(s.reset).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", accessToken: "new-at", provider: "google" }),
    );
  });
  it("decision 21 bis: a failed reset revokes the new session and writes no cookies", async () => {
    s.user = { ...s.user, identities: [identity(new Date(NOW + 500).toISOString())] };
    s.reset.mockResolvedValue(false);
    expect(await cb("code=abc")).toBe("/login?error=sso_failed");
    expect(s.finish).not.toHaveBeenCalled();
    expect(s.signOut).toHaveBeenCalledWith("new-at", "local");
  });
  it("decision 21 bis: a reset left pending by an earlier callback runs again", async () => {
    s.user = {
      ...s.user,
      app_metadata: { huma_credentials_reset_pending: true, huma_identities_acked: ["gid-1"] },
      identities: [identity(new Date(NOW - 60_000).toISOString())],
    };
    expect(await cb("code=abc")).toBe("/dashboard/account?notice=credentials_reset");
    expect(s.reset).toHaveBeenCalledWith(expect.objectContaining({ alreadyPending: true }));
  });
  it("decision 21 bis: not when the same user started the flow", async () => {
    s.state = baseState({ initiatorUserId: "u1" });
    s.user = { ...s.user, identities: [identity(new Date(NOW + 500).toISOString())] };
    expect(await cb("code=abc")).toBe("/dashboard/calendar");
    expect(s.reset).not.toHaveBeenCalled();
  });
  it("accept with another email revokes, writes no cookies and deletes the placeholder", async () => {
    s.state = baseState({ intent: "accept", invitationId: "inv1", placeholderUserId: "ph1" });
    s.invitation = { id: "inv1", email: "otra@acme.com", organization_id: "o1" };
    expect(await cb("code=abc")).toBe("/login?error=email_mismatch");
    expect(s.signOut).toHaveBeenCalledWith("new-at", "local");
    expect(s.finish).not.toHaveBeenCalled();
    expect(s.writeTokens).not.toHaveBeenCalled();
    expect(s.deleteUser).toHaveBeenCalledWith("ph1");
  });
  it("accept claims the invitation and enters the organization", async () => {
    s.state = baseState({ intent: "accept", invitationId: "inv1" });
    s.invitation = { id: "inv1", email: "ana@acme.com", organization_id: "o1" };
    s.claim.mockResolvedValue({ ok: true });
    expect(await cb("code=abc")).toBe("/dashboard");
    expect(s.claim).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", method: "google", createdUser: false }),
    );
    expect(s.writeActiveOrg).toHaveBeenCalledWith("o1");
  });
  it("accept with SSO mismatch keeps the invitation pending", async () => {
    s.state = baseState({ intent: "accept", invitationId: "inv1" });
    s.invitation = { id: "inv1", email: "ana@acme.com", organization_id: "o1" };
    const r = await handleOAuthCallback(new URL("http://x/auth/callback?code=abc"), {
      ssoAllowsInvitation: async () => false,
    });
    expect(r).toBe("/login?error=sso_tenant_mismatch");
    expect(s.claim).not.toHaveBeenCalled();
  });
  it("test intent with another user keeps the previous cookies", async () => {
    s.state = baseState({ intent: "test", initiatorUserId: "u9", redirect: "/dashboard/admin" });
    expect(await cb("code=abc")).toBe("/dashboard/admin?sso_error=email_mismatch");
    expect(s.signOut).toHaveBeenCalledWith("new-at", "local");
    expect(s.writeTokens).not.toHaveBeenCalled();
    expect(s.clearAuth).not.toHaveBeenCalled();
    expect(s.finish).not.toHaveBeenCalled();
  });
  it("test intent with the same user closes the old session; missing TOTP goes to /login", async () => {
    s.state = baseState({ intent: "test", initiatorUserId: "u1", redirect: "/dashboard/admin" });
    const r = await handleOAuthCallback(new URL("http://x/auth/callback?code=abc"), {
      accessStep: async () => "challenge",
    });
    expect(s.signOut).toHaveBeenCalledWith("old-at", "local");
    expect(r).toBe("/login?redirect=%2Fdashboard%2Fadmin");
  });

  it("provider swapped in the authorize URL: old claims of the state provider are not used", async () => {
    s.state = baseState({ provider: "microsoft" });
    const staleAzure = {
      provider: "azure",
      identity_id: "aid-1",
      id: "az",
      created_at: "2026-06-01T00:00:00Z",
      last_sign_in_at: "2026-06-01T00:00:00Z",
      updated_at: "2026-06-01T00:00:00Z",
      identity_data: {
        email: "ana@acme.com",
        custom_claims: {
          tid: "11111111-1111-1111-1111-111111111111",
          oid: "oid-ana",
          xms_edov: true,
        },
      },
    };
    s.user = { ...s.user, identities: [staleAzure, identity("2026-02-01T00:00:00Z")] };
    const recordSso = vi.fn(async () => undefined);
    const r = await handleOAuthCallback(new URL("http://x/auth/callback?code=abc"), { recordSso });
    expect(r).toBe("/login?error=sso_failed");
    expect(recordSso).not.toHaveBeenCalled();
    expect(s.signOut).toHaveBeenCalledWith("new-at", "local");
    expect(s.finish).not.toHaveBeenCalled();
  });
  it("decision 21 bis: a link no callback reviewed resets on the next sign-in", async () => {
    // Linked by Supabase in an earlier flow whose callback failed before marking anything.
    s.user = { ...s.user, app_metadata: {} };
    expect(await cb("code=abc")).toBe("/dashboard/account?notice=credentials_reset");
    expect(s.reset).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1" }));
    expect(s.updateUserById).toHaveBeenCalledWith("u1", {
      app_metadata: { huma_identities_acked: ["gid-1"] },
    });
  });
  it("decision 21 bis: a failed reset does not acknowledge the identity", async () => {
    s.user = { ...s.user, app_metadata: {} };
    s.reset.mockResolvedValue(false);
    expect(await cb("code=abc")).toBe("/login?error=sso_failed");
    expect(s.updateUserById).not.toHaveBeenCalled();
  });
  it("an early failure (expired invitation) does not acknowledge the identity", async () => {
    s.user = { ...s.user, app_metadata: {} };
    s.state = baseState({ intent: "accept", invitationId: "inv1" });
    s.invitation = null;
    expect(await cb("code=abc")).toBe("/login?error=invalid_invitation");
    expect(s.updateUserById).not.toHaveBeenCalled();
  });
  it("a placeholder accepting its invitation is not reset", async () => {
    s.user = { ...s.user, app_metadata: { huma_placeholder: true } };
    s.state = baseState({ intent: "accept", invitationId: "inv1" });
    s.invitation = { id: "inv1", email: "ana@acme.com", organization_id: "o1" };
    s.claim.mockResolvedValue({ ok: true });
    expect(await cb("code=abc")).toBe("/dashboard");
    expect(s.reset).not.toHaveBeenCalled();
  });
});
