import { describe, expect, it, vi } from "vitest";

vi.mock("../auth/audit", () => ({ writeAudit: vi.fn() }));
vi.mock("../supabase", () => ({ createAdminClient: vi.fn() }));

import { purgeOrphanPortalUsers, type PurgeDeps } from "./purge";

function deps(over: Partial<PurgeDeps> = {}): PurgeDeps {
  return {
    orphans: vi.fn(async () => ["u1", "u2"]),
    stillLinked: vi.fn(async (id: string) => id === "u2"),
    deleteUser: vi.fn(async () => true),
    audit: vi.fn(async () => {}),
    ...over,
  };
}

describe("purgeOrphanPortalUsers", () => {
  it("asks for users revoked more than 90 days ago, at most 20", async () => {
    const d = deps();
    await purgeOrphanPortalUsers(d, new Date("2026-12-06T05:10:00Z"));
    expect(d.orphans).toHaveBeenCalledWith("2026-09-07T05:10:00.000Z", 20);
  });

  it("re-checks each user right before deleting it and audits", async () => {
    const d = deps();
    const r = await purgeOrphanPortalUsers(d, new Date("2026-12-06T05:10:00Z"));
    expect(r).toEqual({ deleted: 1, kept: 1 });
    expect(d.deleteUser).toHaveBeenCalledWith("u1");
    expect(d.deleteUser).not.toHaveBeenCalledWith("u2");
    expect(d.audit).toHaveBeenCalledWith("u1");
  });

  it("does not audit a failed delete", async () => {
    const d = deps({ deleteUser: vi.fn(async () => false) });
    await purgeOrphanPortalUsers(d, new Date("2026-12-06T05:10:00Z"));
    expect(d.audit).not.toHaveBeenCalled();
  });
});
