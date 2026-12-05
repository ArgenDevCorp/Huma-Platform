import { beforeEach, describe, expect, it, vi } from "vitest";

const sendSoon = vi.fn(async (_id: string | null | undefined) => {});
vi.mock("../email/send-now", () => ({ sendSoon: (id: string | null | undefined) => sendSoon(id) }));
vi.mock("../links", () => ({
  newDerivedLink: async () => ({ token: "t", nonce: "n", tokenHash: "h" }),
}));

const { assignBuddy } = await import("./service");

function ctxReturning(data: unknown) {
  const rpc = vi.fn(async () => ({ data, error: null }));
  return { ctx: { db: { rpc }, orgId: "org-1", ip: null } as never, rpc };
}

describe("assignBuddy", () => {
  beforeEach(() => sendSoon.mockClear());

  it("sends the assignment mail right away (regression: it waited for the cron)", async () => {
    const { ctx, rpc } = ctxReturning({ buddyId: "b1", outboxId: "o1", unchanged: false });
    const result = await assignBuddy(ctx, { employeeId: "e1", buddyEmployeeId: "e2" });
    expect(result).toEqual({ buddyId: "b1", unchanged: false });
    expect(rpc).toHaveBeenCalledWith(
      "assign_onboarding_buddy",
      expect.objectContaining({ p_org: "org-1", p_token_hash: "h", p_token_nonce: "n" }),
    );
    expect(sendSoon).toHaveBeenCalledWith("o1");
  });

  it("sends nothing when the buddy did not change", async () => {
    const { ctx } = ctxReturning({ buddyId: "b1", outboxId: null, unchanged: true });
    await assignBuddy(ctx, { employeeId: "e1", buddyEmployeeId: "e2" });
    expect(sendSoon).toHaveBeenCalledWith(null);
  });
});
