import { describe, expect, it, vi } from "vitest";
import { resolvePulse, submitPulse, type PulsePublicDeps } from "./public";

const TOKEN = "A".repeat(43);

function deps(result: { data: unknown; error: { code?: string } | null }) {
  const rpc = vi.fn(async () => result);
  return {
    rpc,
    logoUrl: (p: string | null) => (p ? `https://cdn/${p}` : null),
  } as PulsePublicDeps & {
    rpc: typeof rpc;
  };
}

describe("public pulse service", () => {
  it("rejects malformed tokens without calling the database", async () => {
    const d = deps({ data: {}, error: null });
    expect(await resolvePulse("short", null, d)).toEqual({ status: "invalid" });
    expect(await submitPulse("bad token!", {}, null, d)).toEqual({ status: "invalid" });
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it("maps an open pulse and sends only the hash", async () => {
    const d = deps({
      data: {
        status: "open",
        org: { displayName: "Acme", logoPath: "org/logo.png", locale: "es" },
        respondentFirstName: "Bea",
        subjectFirstName: "Ana",
        audience: "buddy",
        stage: "first_week",
        questions: [{ id: "bd_contact", type: "yes_no", text: "¿Pudiste?", required: true }],
        expiresAt: "2027-01-20T00:00:00Z",
      },
      error: null,
    });
    const r = await resolvePulse(TOKEN, "1.2.3.4", d);
    expect(r.status).toBe("open");
    if (r.status === "open") {
      expect(r.org.logoUrl).toBe("https://cdn/org/logo.png");
      expect(r.subjectFirstName).toBe("Ana");
    }
    const args = (d.rpc.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(args)).not.toContain(TOKEN);
  });

  it("maps simple states", async () => {
    for (const status of ["responded", "invalid", "rate_limited"]) {
      expect(await resolvePulse(TOKEN, null, deps({ data: { status }, error: null }))).toEqual({
        status,
      });
    }
  });

  it("maps submit results and 22023 to invalid_answers", async () => {
    expect(
      await submitPulse(TOKEN, { a: 1 }, null, deps({ data: { status: "ok" }, error: null })),
    ).toEqual({ status: "ok" });
    expect(
      await submitPulse(TOKEN, { a: 1 }, null, deps({ data: null, error: { code: "22023" } })),
    ).toEqual({ status: "invalid_answers" });
  });

  it("throws on database errors and unknown states", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      resolvePulse(TOKEN, null, deps({ data: null, error: { code: "XX" } })),
    ).rejects.toThrow();
    await expect(
      resolvePulse(TOKEN, null, deps({ data: { status: "weird" }, error: null })),
    ).rejects.toThrow();
  });
});
