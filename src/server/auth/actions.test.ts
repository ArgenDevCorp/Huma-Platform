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
const writeAudit = vi.fn(async (_entry: Record<string, unknown>) => undefined);
const clearPasskeys = vi.fn(async (_userId: string) => ({ removed: 0, ok: true }));
vi.mock("./audit", () => ({ writeAudit }));
vi.mock("./passkeys", () => ({ clearUserPasskeysChecked: clearPasskeys }));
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
    expect(clearPasskeys).toHaveBeenCalledWith("u1");
  });

  it("audits a failed passkey clean-up instead of swallowing it", async () => {
    clearPasskeys.mockResolvedValueOnce({ removed: 1, ok: false });
    const { resetPassword } = await import("./actions");
    expect(await resetPassword({ password: "new-password-123", tokenHash: "h" })).toEqual({
      ok: true,
    });
    const actions = writeAudit.mock.calls.map((c) => c[0].action);
    expect(actions).toContain("auth.passkeys_cleared");
    expect(actions).toContain("auth.passkeys_clear_failed");
  });

  it("a thrown clean-up is audited too", async () => {
    clearPasskeys.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { resetPassword } = await import("./actions");
    await resetPassword({ password: "new-password-123", tokenHash: "h" });
    expect(writeAudit.mock.calls.map((c) => c[0].action)).toContain("auth.passkeys_clear_failed");
  });
});
