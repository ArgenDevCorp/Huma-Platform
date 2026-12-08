import { beforeAll, describe, expect, it, vi } from "vitest";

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
import { deriveLinkToken } from "../links";

const SECRET = "portal-test-link-signing-secret-0123456789";
const NONCE = "N".repeat(22);
// The real token of the invitation: derived by the server from the stored nonce.
let TOKEN = "";
beforeAll(async () => {
  TOKEN = await deriveLinkToken(SECRET, "portal_invite", NONCE);
});
// A token whose hash a records:edit caller planted with create_portal_invitations.
const PLANTED = "AttackerChosenToken_0123456789abcdefghijklm";
const okPreview = {
  status: "ok",
  tokenNonce: NONCE,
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
    linkSecret: () => SECRET,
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

const base = { firstName: "Eva", lastName: "P", password: "secret-123" };
let input = { token: "", ...base };
beforeAll(() => {
  input = { token: TOKEN, ...base };
});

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
    expect(JSON.stringify(r)).not.toContain(NONCE);
  });

  it("rejects an invitation whose hash the server did not derive", async () => {
    expect(await previewPortalInvitation(PLANTED, deps(), "10.0.0.1")).toEqual({
      status: "invalid",
    });
  });

  it("rejects when the preview carries no nonce or the secret is missing", async () => {
    const { tokenNonce: _drop, ...noNonce } = okPreview;
    void _drop;
    const d = deps({ rpc: vi.fn(async () => ({ data: noNonce, error: null })) });
    expect(await previewPortalInvitation(TOKEN, d, "10.0.0.1")).toEqual({ status: "invalid" });
    const e = deps({
      linkSecret: () => {
        throw new Error("missing");
      },
    });
    expect(await previewPortalInvitation(TOKEN, e, "10.0.0.1")).toEqual({ status: "invalid" });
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

  it("never creates a user for a planted token hash", async () => {
    const d = deps();
    expect(await acceptPortalInvitationUnguarded({ ...input, token: PLANTED }, d)).toEqual({
      ok: false,
      error: "invalid_invitation",
    });
    expect(d.createUser).not.toHaveBeenCalled();
    expect(d.signIn).not.toHaveBeenCalled();
    const calls = (d.rpc as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(calls).not.toContain("portal_invitation_accept");
  });

  it("answers invalid for an unknown invitation", async () => {
    const d = deps({ rpc: vi.fn(async () => ({ data: { status: "invalid" }, error: null })) });
    expect(await acceptPortalInvitationUnguarded(input, d)).toEqual({
      ok: false,
      error: "invalid_invitation",
    });
  });
});
