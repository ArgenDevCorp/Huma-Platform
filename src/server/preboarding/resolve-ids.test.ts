import { describe, expect, it, vi } from "vitest";

// preboarding_resolve hands the organization and employee ids to the server (B10 §5.3, needed
// to encrypt); the public resolve must never forward them to the browser.
vi.mock("../supabase", () => ({
  createAdminClient: () => ({
    rpc: async () => ({
      data: {
        status: "ok",
        firstName: "Ana",
        orgName: "Org",
        collectSensitive: true,
        consented: false,
        consentVersion: null,
        uploadsRemaining: 10,
        bytesRemaining: 100,
        organizationId: "11111111-1111-4111-8111-111111111111",
        employeeId: "22222222-2222-4222-8222-222222222222",
      },
      error: null,
    }),
  }),
}));

const { resolvePreboarding } = await import("./service");

describe("resolvePreboarding", () => {
  it("never returns the organization or employee id", async () => {
    const out = await resolvePreboarding("t".repeat(43), null);
    expect(out).not.toHaveProperty("organizationId");
    expect(out).not.toHaveProperty("employeeId");
    expect(JSON.stringify(out)).not.toContain("11111111-1111");
    expect(out).toMatchObject({ status: "ok", firstName: "Ana", collectSensitive: true });
  });
});
