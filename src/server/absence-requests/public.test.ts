import { describe, expect, it, vi } from "vitest";
import { decideAbsenceAction, resolveAbsenceAction, type ActionPublicDeps } from "./public";

const TOKEN = "A".repeat(43);

function deps(responses: Record<string, unknown>) {
  const rpc = vi.fn(async (fn: string) => ({ data: responses[fn] ?? null, error: null }));
  const d: ActionPublicDeps = { rpc, logoUrl: () => null };
  return { d, rpc };
}

describe("resolveAbsenceAction", () => {
  it("rejects a malformed token without touching the database", async () => {
    const { d, rpc } = deps({});
    expect(await resolveAbsenceAction("short", null, d)).toEqual({ status: "invalid" });
    expect(await resolveAbsenceAction(`${"A".repeat(42)}=`, null, d)).toEqual({
      status: "invalid",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends only the hash and never decides", async () => {
    const { d, rpc } = deps({
      absence_action_resolve: {
        status: "ok",
        org: { displayName: "Acme", locale: "es" },
        today: "2027-03-01",
        request: {
          employeeName: "Eva",
          kind: "notice",
          startOn: "2027-03-01",
          endOn: "2027-03-02",
        },
        team: [],
      },
    });
    const out = await resolveAbsenceAction(TOKEN, "203.0.113.5", d);
    expect(out.status).toBe("ok");
    const calls = rpc.mock.calls as unknown as [string, Record<string, unknown>][];
    expect(calls.map((c) => c[0])).not.toContain("absence_action_decide");
    const args = calls[0][1];
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(args)).not.toContain(TOKEN);
  });

  it("answers invalid for every non-ok status", async () => {
    const { d } = deps({ absence_action_resolve: { status: "invalid" } });
    expect(await resolveAbsenceAction(TOKEN, null, d)).toEqual({ status: "invalid" });
    const r = deps({ absence_action_resolve: { status: "rate_limited" } });
    expect(await resolveAbsenceAction(TOKEN, null, r.d)).toEqual({ status: "rate_limited" });
  });
});

describe("decideAbsenceAction", () => {
  it("requires a comment to reject, without calling the database", async () => {
    const { d, rpc } = deps({});
    expect(await decideAbsenceAction({ token: TOKEN, decision: "reject" }, null, d)).toEqual({
      status: "invalid_input",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps the decision and the conflicts", async () => {
    const ok = deps({ absence_action_decide: { status: "ok", decision: "approved" } });
    expect(await decideAbsenceAction({ token: TOKEN, decision: "approve" }, null, ok.d)).toEqual({
      status: "ok",
      decision: "approved",
    });
    const c = deps({ absence_action_decide: { status: "conflict", code: "absence_overlap" } });
    expect(await decideAbsenceAction({ token: TOKEN, decision: "approve" }, null, c.d)).toEqual({
      status: "conflict",
      code: "absence_overlap",
    });
  });
});
