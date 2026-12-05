import { describe, expect, it, vi } from "vitest";
import { buddyKitFileUrl, resolveBuddyKit, type KitPublicDeps } from "./public";

vi.mock("../supabase", () => ({ createAdminClient: () => ({}) }));

const TOKEN = "a".repeat(43);

function deps(data: unknown): KitPublicDeps & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    rpc: async (fn, args) => {
      calls.push([fn, args]);
      return { data, error: null };
    },
    logoUrl: (p) => (p ? `https://cdn/${p}` : null),
    sign: async (path, name) => ({ url: `https://storage/${path}?n=${name}`, expiresAt: "x" }),
  };
}

describe("public buddy kit", () => {
  it("answers invalid for malformed tokens without calling the database", async () => {
    const d = deps({ status: "ok" });
    expect(await resolveBuddyKit("short", null, d)).toEqual({ status: "invalid" });
    expect(await buddyKitFileUrl("bad token", "f", null, d)).toEqual({ status: "invalid" });
    expect(d.calls).toHaveLength(0);
  });

  it("sends only the sha256 of the token and drops non-https links", async () => {
    const d = deps({
      status: "ok",
      org: { displayName: "Acme", logoPath: "logo.png" },
      kit: {
        title: "Kit",
        body: "b",
        links: [
          { label: "ok", url: "https://wiki.example.com" },
          { label: "bad", url: "javascript:alert(1)" },
        ],
      },
      files: [{ id: "f1", name: "Guia.pdf", mimeType: "application/pdf", sizeBytes: 10 }],
    });
    const r = await resolveBuddyKit(TOKEN, "1.2.3.4", d);
    const [, args] = d.calls[0] as [string, Record<string, unknown>];
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(d.calls)).not.toContain(TOKEN);
    expect(r).toMatchObject({
      status: "ok",
      org: { displayName: "Acme", logoUrl: "https://cdn/logo.png" },
      kit: { links: [{ label: "ok", url: "https://wiki.example.com" }] },
    });
  });

  it("maps every non-ok status to invalid except rate_limited", async () => {
    expect(await resolveBuddyKit(TOKEN, null, deps({ status: "expired" }))).toEqual({
      status: "invalid",
    });
    expect(await resolveBuddyKit(TOKEN, null, deps({ status: "rate_limited" }))).toEqual({
      status: "rate_limited",
    });
  });

  it("returns a signed URL for an authorized file", async () => {
    const r = await buddyKitFileUrl(
      TOKEN,
      "f1",
      null,
      deps({
        status: "ok",
        objectPath: "o/org_resources/f1",
        name: "Guía.pdf",
        mimeType: "application/pdf",
      }),
    );
    expect(r.status).toBe("ok");
    expect(r.status === "ok" && r.url.startsWith("https://storage/o/org_resources/f1")).toBe(true);
    expect(await buddyKitFileUrl(TOKEN, "f1", null, deps({ status: "invalid" }))).toEqual({
      status: "invalid",
    });
  });
});
