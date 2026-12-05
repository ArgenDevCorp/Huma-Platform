import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { consumeRateLimit, hashIp, rateLimitBucket } from "./rate-limit";

describe("hashIp", () => {
  it("returns 64 hex chars; keyed and unkeyed differ", async () => {
    const plain = await hashIp("1.2.3.4");
    const keyed = await hashIp("1.2.3.4", "k".repeat(32));
    expect(plain).toMatch(/^[0-9a-f]{64}$/);
    expect(keyed).toMatch(/^[0-9a-f]{64}$/);
    expect(plain).not.toBe(keyed);
    expect(await hashIp("1.2.3.4", "k".repeat(32))).toBe(keyed);
    expect(await hashIp("1.2.3.5", "k".repeat(32))).not.toBe(keyed);
  });

  it("hashes a missing ip as a fixed bucket", async () => {
    expect(await hashIp(null)).toBe(await hashIp(undefined));
    expect(await hashIp(" ")).toBe(await hashIp(null));
  });
});

describe("rateLimitBucket", () => {
  it("prefixes pub: and caps the length", () => {
    expect(rateLimitBucket("contact", "abc", 600)).toBe("pub:contact:600:abc");
    expect(rateLimitBucket("contact", "x".repeat(300), 600)).toHaveLength(200);
    expect(() => rateLimitBucket("Bad Scope", "x", 1)).toThrow();
  });
});

function fakeClient(results: { data: unknown; error: unknown }[]) {
  const rpc = vi.fn(
    async (_fn: string, _args: unknown) => results.shift() ?? { data: true, error: null },
  );
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("consumeRateLimit", () => {
  const rules = [
    { max: 5, windowSeconds: 600 },
    { max: 20, windowSeconds: 86_400 },
  ];

  it("counts every rule and allows when all are under the limit", async () => {
    const { client, rpc } = fakeClient([]);
    expect(await consumeRateLimit(client, "contact", "h", rules)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("consume_rate_limit", {
      p_bucket: "pub:contact:600:h",
      p_max: 5,
      p_window_seconds: 600,
    });
  });

  it("denies when any rule is over the limit", async () => {
    const { client } = fakeClient([
      { data: true, error: null },
      { data: false, error: null },
    ]);
    expect(await consumeRateLimit(client, "contact", "h", rules)).toBe(false);
  });

  it("throws on an RPC error (fail closed)", async () => {
    const { client } = fakeClient([{ data: null, error: { code: "42501" } }]);
    await expect(consumeRateLimit(client, "contact", "h", rules)).rejects.toThrow(
      "rate_limit_error",
    );
  });
});
