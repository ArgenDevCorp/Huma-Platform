import { beforeEach, describe, expect, it, vi } from "vitest";

// Minimal in-memory stand-in for the service-role client: one invitation row, recording
// the order of side effects so the test can assert the claim happens before any account.
type Invitation = {
  id: string;
  organization_id: string;
  email: string;
  role: "member" | "admin";
  module_permissions: Record<string, string>;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  organizations: { name: string };
};

const state = vi.hoisted(() => ({
  invitation: null as unknown as Invitation,
  events: [] as string[],
  onLookup: null as null | (() => void),
  permissionRows: [] as unknown[],
  failPermissions: false,
}));

function invitationsTable() {
  const filters: Array<(r: Invitation) => boolean> = [];
  let patch: Partial<Invitation> | null = null;
  const builder = {
    select: () => builder,
    update: (p: Partial<Invitation>) => {
      patch = p;
      return builder;
    },
    eq: (col: keyof Invitation, v: unknown) => {
      filters.push((r) => r[col] === v);
      return builder;
    },
    is: (col: keyof Invitation, v: unknown) => {
      filters.push((r) => r[col] === v);
      return builder;
    },
    gt: (col: keyof Invitation, v: string) => {
      filters.push((r) => String(r[col]) > v);
      return builder;
    },
    maybeSingle: async () => {
      const snapshot = { ...state.invitation };
      state.onLookup?.();
      return { data: snapshot, error: null };
    },
    then: (resolve: (v: unknown) => void) => {
      const match = filters.every((f) => f(state.invitation));
      if (patch && match) {
        Object.assign(state.invitation, patch);
        state.events.push(patch.accepted_at ? "claim" : "unclaim");
      }
      resolve({ data: match ? [{ id: state.invitation.id }] : [], error: null });
    },
  };
  return builder;
}

vi.mock("../supabase", () => ({
  createAdminClient: () => ({
    // B10 A3 rate-limit counters: always under the limit here.
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      if (table === "invitations") return invitationsTable();
      if (table === "module_permissions") {
        return {
          insert: async (rows: unknown[]) => {
            state.events.push("permissions");
            if (state.failPermissions) return { error: { code: "XX000" } };
            state.permissionRows = rows;
            return { error: null };
          },
        };
      }
      return {
        delete: () => ({
          eq: async () => {
            state.events.push("deleteMembership");
            return { error: null };
          },
        }),
        insert: () => ({
          select: () => ({
            single: async () => {
              state.events.push("membership");
              return { data: { id: "m1" }, error: null };
            },
          }),
        }),
      };
    },
    auth: {
      admin: {
        createUser: async () => {
          state.events.push("createUser");
          return { data: { user: { id: "u1" } }, error: null };
        },
        deleteUser: async () => {
          state.events.push("deleteUser");
          return { error: null };
        },
      },
    },
  }),
}));
vi.mock("./clients", () => ({
  createAuthClient: () => ({
    auth: { signInWithPassword: async () => ({ data: { session: null, user: null }, error: {} }) },
  }),
}));
vi.mock("./session", () => ({ getSession: async () => null }));
vi.mock("./cookies", () => ({
  clearAuthCookies: vi.fn(),
  readActiveOrg: vi.fn(),
  writeActiveOrg: vi.fn(),
  writeTokens: vi.fn(),
}));
vi.mock("./audit", () => ({ writeAudit: vi.fn(async () => {}) }));
vi.mock("./sso-policy", () => ({ orgSsoProviders: async () => null }));
vi.mock("@tanstack/react-start/server", () => ({ getRequestUrl: () => new URL("http://x") }));

const { acceptInvitation } = await import("./actions");

const input = { token: "a".repeat(43), firstName: "A", lastName: "B", password: "pw-123456" };

describe("acceptInvitation", () => {
  beforeEach(() => {
    state.events = [];
    state.onLookup = null;
    state.permissionRows = [];
    state.failPermissions = false;
    state.invitation = {
      id: "i1",
      organization_id: "o1",
      email: "new@test.local",
      role: "member",
      module_permissions: {},
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      accepted_at: null,
      revoked_at: null,
      organizations: { name: "Org" },
    };
  });

  it("claims the invitation before creating the account", async () => {
    await expect(acceptInvitation(input)).resolves.toEqual({ ok: true });
    expect(state.events).toEqual(["claim", "createUser", "membership"]);
  });

  it("never creates an account when the invitation was already claimed", async () => {
    // A concurrent submit wins the race between the lookup and the claim.
    state.onLookup = () => {
      state.invitation.accepted_at = new Date().toISOString();
    };
    await expect(acceptInvitation(input)).resolves.toEqual({
      ok: false,
      error: "invalid_invitation",
      captcha: false,
    });
    expect(state.events).not.toContain("createUser");
    expect(state.events).not.toContain("deleteUser");
  });

  it("applies the invitation's module permissions to a new leader/member", async () => {
    state.invitation.module_permissions = { home: "view", payroll: "edit", calendar: "none" };
    await expect(acceptInvitation(input)).resolves.toEqual({ ok: true });
    expect(state.events).toEqual(["claim", "createUser", "membership", "permissions"]);
    expect(state.permissionRows).toEqual([
      { membership_id: "m1", module: "home", access: "view" },
      { membership_id: "m1", module: "payroll", access: "edit" },
    ]);
  });

  it("never writes a matrix for owner/admin invitations", async () => {
    state.invitation.role = "admin";
    state.invitation.module_permissions = { home: "view" };
    await expect(acceptInvitation(input)).resolves.toEqual({ ok: true });
    expect(state.events).not.toContain("permissions");
  });

  it("rolls everything back when the permissions cannot be written", async () => {
    state.invitation.module_permissions = { records: "view" };
    state.failPermissions = true;
    await expect(acceptInvitation(input)).resolves.toEqual({
      ok: false,
      error: "failed",
      captcha: false,
    });
    expect(state.events).toEqual([
      "claim",
      "createUser",
      "membership",
      "permissions",
      "deleteMembership",
      "unclaim",
      "deleteUser",
    ]);
    expect(state.invitation.accepted_at).toBeNull();
  });
});
