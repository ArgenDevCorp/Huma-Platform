import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => ({ error: null }));
const writeTokens = vi.fn();
const session = { access_token: "at-new", refresh_token: "rt-new" };

vi.mock("@tanstack/react-start/server", () => ({ getRequestUrl: () => new URL("https://x.test") }));
vi.mock("../supabase", () => ({
  // rpc: the B10 A3 rate-limit counters (always under the limit here).
  createAdminClient: () => ({
    auth: { admin: { signOut } },
    rpc: async () => ({ data: true, error: null }),
  }),
}));
vi.mock("./audit", () => ({ writeAudit: vi.fn(async () => undefined) }));
vi.mock("./session", () => ({ getSession: vi.fn() }));
vi.mock("./cookies", () => ({
  writeTokens,
  clearAuthCookies: vi.fn(),
  readActiveOrg: vi.fn(),
  writeActiveOrg: vi.fn(),
}));
vi.mock("./clients", () => ({
  createAuthClient: () => ({
    auth: {
      verifyOtp: async () => ({ error: null }),
      updateUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
      getSession: async () => ({ data: { session } }),
    },
  }),
}));

describe("resetPassword", () => {
  beforeEach(() => vi.clearAllMocks());

  it("revokes every other session of the user after changing the password", async () => {
    const { resetPassword } = await import("./actions");
    const result = await resetPassword({ password: "new-password-123", tokenHash: "h" });
    expect(result).toEqual({ ok: true });
    expect(signOut).toHaveBeenCalledWith("at-new", "others");
    expect(writeTokens).toHaveBeenCalledWith(session);
  });
});
