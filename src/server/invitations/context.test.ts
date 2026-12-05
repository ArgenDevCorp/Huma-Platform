import { beforeEach, describe, expect, it, vi } from "vitest";

const requireSession = vi.fn();
const getMfaState = vi.fn();

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("../auth/clients", () => ({ createUserClient: vi.fn(() => ({})) }));
vi.mock("../auth/session", () => ({
  AuthError: class AuthError extends Error {},
  requireSession: () => requireSession(),
}));
vi.mock("../auth/mfa", () => ({ getMfaState: (s: unknown) => getMfaState(s) }));

const { requireOrgAdmin } = await import("./context");

const session = {
  accessToken: "t",
  user: { id: "u1" },
  activeOrganizationId: "o1",
  memberships: [{ organizationId: "o1", role: "admin" }],
};

describe("requireOrgAdmin MFA gate (B10 A4)", () => {
  beforeEach(() => {
    requireSession.mockResolvedValue(session);
    getMfaState.mockReset();
  });

  it("allows an admin whose MFA step is done", async () => {
    getMfaState.mockResolvedValue({ step: "ok" });
    await expect(requireOrgAdmin()).resolves.toMatchObject({ orgId: "o1", role: "admin" });
  });

  it.each(["challenge", "enroll"])("rejects a session with pending step %s", async (step) => {
    getMfaState.mockResolvedValue({ step });
    await expect(requireOrgAdmin()).rejects.toMatchObject({ code: "forbidden" });
  });

  it("fails closed when the MFA state cannot be read", async () => {
    getMfaState.mockRejectedValue(new Error("down"));
    await expect(requireOrgAdmin()).rejects.toMatchObject({ code: "forbidden" });
  });
});
