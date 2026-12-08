import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../request-ip", () => ({ clientIp: () => "203.0.113.5" }));
const insert = vi.fn(
  async (_row: unknown): Promise<{ error: { message: string } | null }> => ({
    error: null,
  }),
);
vi.mock("../supabase", () => ({
  createAdminClient: () => ({ from: () => ({ insert: (row: unknown) => insert(row) }) }),
}));

import { AuditWriteError, writeAudit, writeAuditOrFail } from "./audit";

const ENTRY = { organizationId: "org-a", actorUserId: "u1", action: "people.exported" };

beforeEach(() => {
  insert.mockReset();
  insert.mockImplementation(async () => ({ error: null }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("writeAuditOrFail (B22 security fixes)", () => {
  it("stores the row with the client ip", async () => {
    await writeAuditOrFail(ENTRY);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ action: "people.exported", ip: "203.0.113.5" }),
    );
  });

  it("throws when the insert returns an error", async () => {
    insert.mockImplementation(async () => ({ error: { message: "timeout" } }));
    await expect(writeAuditOrFail(ENTRY)).rejects.toBeInstanceOf(AuditWriteError);
  });

  it("throws when the client itself throws", async () => {
    insert.mockImplementation(async () => {
      throw new Error("network");
    });
    await expect(writeAuditOrFail(ENTRY)).rejects.toBeInstanceOf(AuditWriteError);
  });
});

describe("writeAudit", () => {
  it("stays tolerant: never throws on insert errors", async () => {
    insert.mockImplementation(async () => {
      throw new Error("network");
    });
    await expect(writeAudit(ENTRY)).resolves.toBeUndefined();
    insert.mockImplementation(async () => ({ error: { message: "timeout" } }));
    await expect(writeAudit(ENTRY)).resolves.toBeUndefined();
  });
});
