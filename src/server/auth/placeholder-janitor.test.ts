import { describe, expect, it, vi } from "vitest";

vi.mock("../supabase", () => ({ createAdminClient: vi.fn() }));
vi.mock("./audit", () => ({ writeAudit: vi.fn() }));

import { PLACEHOLDER_BATCH, purgeStalePlaceholders } from "./placeholder-janitor";

describe("placeholder janitor", () => {
  it("deletes what the RPC returns, at most 50, and audits each deletion", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `u${i}`);
    const stale = vi.fn(async () => ids);
    const deleteUser = vi.fn(async (id: string) => id !== "u1");
    const audit = vi.fn(async () => {});
    const n = await purgeStalePlaceholders({ stale, deleteUser, audit });
    expect(stale).toHaveBeenCalledWith(PLACEHOLDER_BATCH);
    expect(deleteUser).toHaveBeenCalledTimes(50);
    expect(n).toBe(49);
    expect(audit).toHaveBeenCalledTimes(49);
  });
});
