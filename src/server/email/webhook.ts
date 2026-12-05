/**
 * Resend webhook (design §6): Svix signature checked over the raw body BEFORE parsing, old
 * timestamps rejected, body capped at 64 KiB, events stored idempotently by `svix-id`.
 * No `svix` dependency: ~30 lines of Web Crypto. Logs: `email.webhook.<code>` and the id.
 */
import type { EventType, OutboxQueue } from "./queue";

export const WEBHOOK_MAX_BYTES = 64 * 1024;
export const WEBHOOK_TOLERANCE_SECONDS = 300;

const HANDLED: Record<string, EventType> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delivery_delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * True when one of the `v1,<base64>` entries of `signatureHeader` is
 * base64(HMAC-SHA256(base64decode(secret without "whsec_"), `${id}.${timestamp}.${body}`)).
 * `crypto.subtle.verify` compares in constant time.
 */
export async function verifySvixSignature(
  secret: string,
  id: string,
  timestamp: string,
  rawBody: string,
  signatureHeader: string,
): Promise<boolean> {
  const keyBytes = base64ToBytes(secret.startsWith("whsec_") ? secret.slice(6) : secret);
  if (!keyBytes || keyBytes.length === 0) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const data = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);
  for (const part of signatureHeader.split(" ")) {
    const [version, sig] = part.split(",", 2);
    if (version !== "v1" || !sig) continue;
    const sigBytes = base64ToBytes(sig);
    if (!sigBytes || sigBytes.length !== 32) continue;
    if (await crypto.subtle.verify("HMAC", key, sigBytes, data)) return true;
  }
  return false;
}

/** Reads the body as text, giving up past `max` bytes even if Content-Length lies. */
export async function readCappedBody(
  request: Request,
  max = WEBHOOK_MAX_BYTES,
): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export type WebhookDeps = {
  secret: string | undefined;
  queue: Pick<OutboxQueue, "recordEvent">;
  now?: () => number;
};

function reply(status: number, code: string, svixId?: string | null): Response {
  console.info(`email.webhook.${code}${svixId ? ` id=${svixId.slice(0, 64)}` : ""}`);
  if (status === 204) return new Response(null, { status });
  return Response.json({ error: code }, { status });
}

type ResendEvent = {
  type?: unknown;
  created_at?: unknown;
  data?: {
    email_id?: unknown;
    created_at?: unknown;
    bounce?: { type?: unknown; subType?: unknown };
  };
};

export async function handleEmailWebhook(request: Request, deps: WebhookDeps): Promise<Response> {
  if (!deps.secret) return reply(503, "webhook_disabled");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > WEBHOOK_MAX_BYTES) return reply(413, "too_large");

  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  if (!id || !timestamp || !signature || id.length > 128 || !/^\d{1,12}$/.test(timestamp)) {
    return reply(401, "invalid_signature");
  }
  const nowSeconds = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) {
    return reply(401, "stale_timestamp", id);
  }

  const raw = await readCappedBody(request);
  if (raw === null) return reply(413, "too_large", id);
  if (!(await verifySvixSignature(deps.secret, id, timestamp, raw, signature))) {
    return reply(401, "invalid_signature", id);
  }

  let event: ResendEvent;
  try {
    event = JSON.parse(raw) as ResendEvent;
  } catch {
    return reply(400, "invalid_json", id);
  }
  const type = typeof event.type === "string" ? HANDLED[event.type] : undefined;
  if (!type) return reply(204, "ignored", id);

  const messageId =
    typeof event.data?.email_id === "string" ? event.data.email_id.slice(0, 128) : null;
  const occurredRaw = typeof event.created_at === "string" ? event.created_at : null;
  const occurred =
    occurredRaw && !Number.isNaN(Date.parse(occurredRaw)) ? occurredRaw : new Date().toISOString();
  const bounceType = typeof event.data?.bounce?.type === "string" ? event.data.bounce.type : null;
  // Minimal payload: never addresses or subjects.
  const payload: Record<string, unknown> = { type: event.type, created_at: occurred };
  if (bounceType) payload.bounce_type = bounceType.slice(0, 40);

  try {
    const inserted = await deps.queue.recordEvent({
      providerEventId: id,
      providerMessageId: messageId,
      type,
      payload,
      occurredAt: occurred,
      hardBounce: type === "bounced" && bounceType?.toLowerCase() === "permanent",
    });
    return reply(204, inserted ? "stored" : "duplicate", id);
  } catch {
    // 5xx makes Resend/Svix retry later.
    return reply(500, "store_failed", id);
  }
}
