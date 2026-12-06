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

describe("toSuggestions (B20 part D)", async () => {
  const { toSuggestions } = await import("./service");
  it("keeps known reason codes only and defaults missing numbers", () => {
    const out = toSuggestions([
      {
        employeeId: "e1",
        name: "Eva",
        position: null,
        departmentName: "Eng",
        locationName: null,
        score: 65,
        load: 0,
        reasons: ["same_department", "speaks_pt", 3, "available"],
      },
      { employeeId: "e2", name: "Leo" },
      "garbage",
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].reasons).toEqual(["same_department", "available"]);
    expect(out[1]).toMatchObject({ score: 0, load: 0, reasons: [], position: null });
  });

  it("asks the RPC for the top 5 of one new hire", async () => {
    const { getBuddySuggestions } = await import("./service");
    const { ctx, rpc } = ctxReturning([]);
    await getBuddySuggestions(ctx, { employeeId: "h1" });
    expect(rpc).toHaveBeenCalledWith("onboarding_buddy_suggestions", {
      p_org: "org-1",
      p_employee: "h1",
      p_limit: 5,
    });
  });
});
