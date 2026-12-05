import { describe, expect, it, vi } from "vitest";
import { handleEmailWebhook, verifySvixSignature, WEBHOOK_MAX_BYTES } from "./webhook";

// Fixed vector from the Svix documentation / reference libraries.
const DOC = {
  secret: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", // gitleaks:allow (Svix docs example)
  id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
  timestamp: "1614265330",
  body: '{"test": 2432232314}',
  signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
};

const SECRET = "whsec_" + btoa("0123456789abcdef0123456789abcdef");

async function sign(id: string, ts: string, body: string, secret = SECRET) {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)),
  );
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

const NOW = 1_800_000_000_000;
const TS = String(NOW / 1000);

async function request(body: string, over: Record<string, string> = {}) {
  const headers: Record<string, string> = {
    "svix-id": "msg_1",
    "svix-timestamp": TS,
    "svix-signature": await sign("msg_1", TS, body),
    ...over,
  };
  return new Request("http://x/api/webhooks/email", { method: "POST", body, headers });
}

const deps = (recordEvent = vi.fn(async () => true)) => ({
  secret: SECRET,
  queue: { recordEvent },
  now: () => NOW,
});

const bounced = JSON.stringify({
  type: "email.bounced",
  created_at: "2026-12-05T10:00:00.000Z",
  data: { email_id: "re_1", to: ["ana@x.io"], subject: "secret", bounce: { type: "Permanent" } },
});

describe("verifySvixSignature", () => {
  it("accepts the documented vector and rejects tampering", async () => {
    expect(
      await verifySvixSignature(DOC.secret, DOC.id, DOC.timestamp, DOC.body, DOC.signature),
    ).toBe(true);
    expect(
      await verifySvixSignature(DOC.secret, DOC.id, DOC.timestamp, DOC.body + " ", DOC.signature),
    ).toBe(false);
    expect(
      await verifySvixSignature(
        DOC.secret,
        DOC.id,
        DOC.timestamp,
        DOC.body,
        `v1,bad v2,x ${DOC.signature}`,
      ),
    ).toBe(true);
  });
});

describe("handleEmailWebhook", () => {
  it("503 without a secret", async () => {
    const res = await handleEmailWebhook(await request(bounced), { ...deps(), secret: undefined });
    expect(res.status).toBe(503);
  });

  it("stores a signed bounce with a minimal payload and hard-bounce flag", async () => {
    const d = deps();
    const res = await handleEmailWebhook(await request(bounced), d);
    expect(res.status).toBe(204);
    expect(d.queue.recordEvent).toHaveBeenCalledWith({
      providerEventId: "msg_1",
      providerMessageId: "re_1",
      type: "bounced",
      payload: {
        type: "email.bounced",
        created_at: "2026-12-05T10:00:00.000Z",
        bounce_type: "Permanent",
      },
      occurredAt: "2026-12-05T10:00:00.000Z",
      hardBounce: true,
    });
  });

  it("answers 204 for duplicates and ignored types", async () => {
    expect(
      (await handleEmailWebhook(await request(bounced), deps(vi.fn(async () => false)))).status,
    ).toBe(204);
    const d = deps();
    const opened = JSON.stringify({ type: "email.opened", data: {} });
    expect((await handleEmailWebhook(await request(opened), d)).status).toBe(204);
    expect(d.queue.recordEvent).not.toHaveBeenCalled();
  });

  it("rejects bad signatures, missing headers and stale timestamps before parsing", async () => {
    const d = deps();
    const r1 = await request("not json", { "svix-signature": "v1,AAAA" });
    expect((await handleEmailWebhook(r1, d)).status).toBe(401);
    const r2 = await request(bounced, { "svix-id": "" });
    expect((await handleEmailWebhook(r2, d)).status).toBe(401);
    const old = String(NOW / 1000 - 301);
    const r3 = await request(bounced, {
      "svix-timestamp": old,
      "svix-signature": await sign("msg_1", old, bounced),
    });
    expect((await handleEmailWebhook(r3, d)).status).toBe(401);
    expect(d.queue.recordEvent).not.toHaveBeenCalled();
  });

  it("413 for bodies over 64 KiB even without a truthful content-length", async () => {
    const big = "x".repeat(WEBHOOK_MAX_BYTES + 1);
    expect((await handleEmailWebhook(await request(big), deps())).status).toBe(413);
  });

  it("500 when storing fails (provider retries)", async () => {
    const failing = vi.fn(async () => {
      throw new Error("db");
    });
    expect((await handleEmailWebhook(await request(bounced), deps(failing))).status).toBe(500);
  });
});
