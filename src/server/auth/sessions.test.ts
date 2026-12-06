import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  signOut: vi.fn(),
  audit: vi.fn(async (_entry: Record<string, unknown>) => undefined),
}));
vi.mock("./clients", () => ({ createUserClient: () => ({ rpc: state.rpc }) }));
vi.mock("../supabase", () => ({
  createAdminClient: () => ({ auth: { admin: { signOut: state.signOut } } }),
}));
vi.mock("./audit", () => ({ writeAudit: state.audit }));
vi.mock("../request-ip", () => ({ clientIp: () => "203.0.113.9" }));

import type { Session } from "./session";
import { listMySessions, revokeMySession, revokeOtherSessions } from "./sessions";

const session = { accessToken: "at", user: { id: "u1" } } as unknown as Session;

describe("own sessions", () => {
  beforeEach(() => {
    state.rpc.mockReset();
    state.signOut.mockReset();
    state.audit.mockClear();
  });

  it("maps the list", async () => {
    state.rpc.mockResolvedValue({
      data: [
        {
          id: "s1",
          created_at: "2026-12-01T00:00:00Z",
          refreshed_at: null,
          user_agent: "Mozilla/5.0",
          ip: "1.2.3.4",
          aal: "aal1",
          is_current: true,
        },
      ],
      error: null,
    });
    expect(await listMySessions(session)).toEqual({
      ok: true,
      sessions: [
        {
          id: "s1",
          createdAt: "2026-12-01T00:00:00Z",
          lastUsedAt: "2026-12-01T00:00:00Z",
          userAgent: "Mozilla/5.0",
          ip: "1.2.3.4",
          aal: "aal1",
          current: true,
        },
      ],
    });
  });

  it("reports forbidden from the RPC (TOTP without aal2)", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await listMySessions(session)).toEqual({ ok: false, error: "forbidden" });
  });

  it("revoke passes the IP and reports not_found", async () => {
    state.rpc.mockResolvedValue({ data: false, error: null });
    expect(await revokeMySession(session, "s2")).toEqual({ ok: false, error: "not_found" });
    expect(state.rpc).toHaveBeenCalledWith("revoke_my_session", {
      p_session_id: "s2",
      p_ip: "203.0.113.9",
    });
  });

  it("closing the others checks the aal2 rule first", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await revokeOtherSessions(session)).toEqual({ ok: false, error: "forbidden" });
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("closing the others signs out 'others' and audits", async () => {
    state.rpc.mockResolvedValue({ data: [], error: null });
    state.signOut.mockResolvedValue({ error: null });
    expect(await revokeOtherSessions(session)).toEqual({ ok: true });
    expect(state.signOut).toHaveBeenCalledWith("at", "others");
    expect(state.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "auth.sessions_revoked_others", organizationId: null }),
    );
  });
});
