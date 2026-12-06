import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as unknown,
  signOut: vi.fn(async () => ({ error: null })),
  writeTokens: vi.fn(),
  clear: vi.fn(),
  writeOrg: vi.fn(),
  audit: vi.fn(async () => undefined),
}));

vi.mock("../supabase", () => ({
  createAdminClient: () => ({ auth: { admin: { signOut: state.signOut } } }),
}));
vi.mock("./audit", () => ({ writeAudit: state.audit }));
vi.mock("./cookies", () => ({
  clearAuthCookies: state.clear,
  readActiveOrg: () => undefined,
  writeActiveOrg: state.writeOrg,
  writeTokens: state.writeTokens,
}));
vi.mock("./session", () => ({ loadSessionReadOnly: vi.fn(async () => state.session) }));

import { finishSignIn } from "./sign-in";

const tokens = { access_token: "at", refresh_token: "rt" };

function makeSession(memberships: number, accounts: number) {
  return {
    user: { id: "u1", email: "a@b.com" },
    profile: null,
    memberships: Array.from({ length: memberships }, (_, i) => ({ organizationId: `o${i}` })),
    employeeAccounts: Array.from({ length: accounts }, (_, i) => ({ organizationId: `p${i}` })),
    activeOrganizationId: memberships > 0 ? "o0" : null,
    accessToken: "at",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("finishSignIn", () => {
  it("revokes and answers no_access without memberships, writing no session cookies", async () => {
    state.session = makeSession(0, 0);
    expect(await finishSignIn(tokens, { method: "passkey" })).toEqual({
      ok: false,
      error: "no_access",
    });
    expect(state.signOut).toHaveBeenCalledWith("at", "local");
    expect(state.writeTokens).not.toHaveBeenCalled();
    expect(state.writeOrg).not.toHaveBeenCalled();
    expect(state.audit).not.toHaveBeenCalled();
  });

  it("treats an invalid token as no_access", async () => {
    state.session = null;
    expect(await finishSignIn(tokens, { method: "password" })).toMatchObject({ ok: false });
    expect(state.writeTokens).not.toHaveBeenCalled();
  });

  it("writes cookies and audits the method for a member", async () => {
    state.session = makeSession(1, 0);
    expect(await finishSignIn(tokens, { method: "passkey" })).toMatchObject({
      ok: true,
      home: "/dashboard",
    });
    expect(state.writeTokens).toHaveBeenCalledWith(tokens);
    expect(state.writeOrg).toHaveBeenCalledWith("o0");
    expect(state.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth.login",
        organizationId: "o0",
        metadata: { method: "passkey" },
      }),
    );
  });

  it("lets portal-only users in, to the portal (B14)", async () => {
    state.session = makeSession(0, 1);
    expect(await finishSignIn(tokens, { method: "password" })).toMatchObject({
      ok: true,
      home: "/portal",
    });
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "p0" }));
  });
});
