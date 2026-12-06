import { describe, expect, it, vi } from "vitest";

vi.mock("../supabase", () => ({ createAdminClient: vi.fn() }));
vi.mock("./clients", () => ({ createAuthClient: vi.fn() }));
vi.mock("./cookies", () => ({ writePortalOrg: vi.fn(), writeTokens: vi.fn() }));
vi.mock("./session", () => ({ getSession: vi.fn() }));
vi.mock("../request-ip", () => ({ clientIp: () => "10.0.0.1" }));
vi.mock("./actions", () => ({ guardAttempt: vi.fn(), failAttempt: vi.fn() }));

import {
  acceptPortalInvitationUnguarded,
  previewPortalInvitation,
  type PortalAcceptDeps,
} from "./portal-accept";

const TOKEN = "a".repeat(43);
const okPreview = {
  status: "ok",
  email: "Eva@Acme.com",
  orgName: "Acme",
  firstName: "Eva",
  lastName: "P",
};

function deps(over: Partial<PortalAcceptDeps> = {}): PortalAcceptDeps {
  return {
    rpc: vi.fn(async (fn: string) =>
      fn === "portal_invitation_preview"
        ? { data: okPreview, error: null }
        : { data: { status: "ok", organizationId: "o1" }, error: null },
    ),
    createUser: vi.fn(async () => ({ userId: "u1", errorCode: null })),
    deleteUser: vi.fn(async () => {}),
    signIn: vi.fn(async () => ({
      userId: "u1",
      session: { access_token: "at", refresh_token: "rt" },
    })),
    currentEmail: vi.fn(async () => null),
    onSignedIn: vi.fn(),
    ...over,
  };
}

const input = { token: TOKEN, firstName: "Eva", lastName: "P", password: "secret-123" };

describe("previewPortalInvitation", () => {
  it("rejects a malformed token without touching the database", async () => {
    const d = deps();
    expect(await previewPortalInvitation("short", d)).toEqual({ status: "invalid" });
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it("sends only the hash of the token", async () => {
    const d = deps();
    const r = await previewPortalInvitation(TOKEN, d, "10.0.0.1");
    expect(r).toMatchObject({ status: "ok", organizationName: "Acme" });
    const args = (d.rpc as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(args)).not.toContain(TOKEN);
  });
});

describe("acceptPortalInvitationUnguarded", () => {
  it("creates the user, links it and signs in with the portal org", async () => {
    const d = deps();
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({ ok: true });
    expect(d.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "eva@acme.com" }));
    expect(d.onSignedIn).toHaveBeenCalledWith({ access_token: "at", refresh_token: "rt" }, "o1");
  });

  it("asks for the existing account's password", async () => {
    const d = deps({
      createUser: vi.fn(async () => ({ userId: null, errorCode: "email_exists" })),
      signIn: vi.fn(async () => ({ userId: null, session: null })),
    });
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({
      ok: false,
      error: "existing_account_password",
    });
  });

  it("removes the user it created when the link cannot be written", async () => {
    const d = deps({
      rpc: vi.fn(async (fn: string) =>
        fn === "portal_invitation_preview"
          ? { data: okPreview, error: null }
          : { data: { status: "already_linked" }, error: null },
      ),
    });
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({
      ok: false,
      error: "already_linked",
    });
    expect(d.deleteUser).toHaveBeenCalledWith("u1");
    expect(d.onSignedIn).not.toHaveBeenCalled();
  });

  it("never deletes an existing account", async () => {
    const d = deps({
      createUser: vi.fn(async () => ({ userId: null, errorCode: "email_exists" })),
      rpc: vi.fn(async (fn: string) =>
        fn === "portal_invitation_preview"
          ? { data: okPreview, error: null }
          : { data: { status: "invalid" }, error: null },
      ),
    });
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({
      ok: false,
      error: "invalid_invitation",
    });
    expect(d.deleteUser).not.toHaveBeenCalled();
  });

  it("rejects a session of another address", async () => {
    const d = deps({ currentEmail: vi.fn(async () => "otro@acme.com") });
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({
      ok: false,
      error: "email_mismatch",
    });
    expect(d.createUser).not.toHaveBeenCalled();
  });

  it("answers invalid for an unknown invitation", async () => {
    const d = deps({ rpc: vi.fn(async () => ({ data: { status: "invalid" }, error: null })) });
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({
      ok: false,
      error: "invalid_invitation",
    });
  });
});
