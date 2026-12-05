import { describe, expect, it, vi } from "vitest";
import {
  formatFrom,
  RESEND_ENDPOINT,
  resendTransport,
  safeReplyTo,
  selectTransport,
  type OutgoingEmail,
} from "./transport";

const mail: OutgoingEmail = {
  outboxId: "o1",
  kind: "invitation",
  from: { name: 'Acme "SA" <x>\r\n vía HUMA', address: "no-reply@mail.sekai.com.ar" },
  to: "ana@sekai.com.ar",
  replyTo: "rrhh@acme.com",
  subject: "s",
  html: "<p>h</p>",
  text: "t",
  idempotencyKey: "invitation:1:1",
};

const res = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("headers", () => {
  it("sanitizes the display name and the reply-to", () => {
    expect(formatFrom(mail.from)).toBe('"Acme SA x vía HUMA" <no-reply@mail.sekai.com.ar>');
    expect(safeReplyTo(" RRHH@acme.com ")).toBe("rrhh@acme.com");
    expect(safeReplyTo("a@b.com, c@d.com")).toBeNull();
    expect(safeReplyTo("x\r\nBcc: a@b.com")).toBeNull();
  });
});

describe("resendTransport", () => {
  it("posts with auth and idempotency headers", async () => {
    const fetchMock = vi.fn(async () => res(200, { id: "re_123" }));
    const out = await resendTransport("re_key", fetchMock as unknown as typeof fetch).send(mail);
    expect(out).toEqual({ ok: true, messageId: "re_123" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RESEND_ENDPOINT);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_key");
    expect(headers["Idempotency-Key"]).toBe("invitation:1:1");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      to: ["ana@sekai.com.ar"],
      reply_to: "rrhh@acme.com",
      subject: "s",
    });
  });

  it.each([
    [422, true, "provider_rejected_422"],
    [403, true, "provider_rejected_403"],
    [429, false, "provider_rate_limited"],
    [503, false, "provider_unavailable"],
  ])("maps HTTP %s", async (status, permanent, code) => {
    const fetchMock = vi.fn(async () => res(status));
    const out = await resendTransport("k", fetchMock as unknown as typeof fetch).send(mail);
    expect(out).toEqual({ ok: false, permanent, code });
  });

  it("retries network errors", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const out = await resendTransport("k", fetchMock as unknown as typeof fetch).send(mail);
    expect(out).toEqual({ ok: false, permanent: false, code: "provider_network" });
  });
});

describe("selectTransport", () => {
  it("uses Resend only with key and domain", () => {
    expect(selectTransport({ appEnv: "staging", apiKey: "k", fromDomain: "d" }).name).toBe(
      "resend",
    );
    expect(selectTransport({ appEnv: "staging", apiKey: "k" }).name).toBe("log");
    expect(selectTransport({ appEnv: "production", fromDomain: "d" }).name).toBe("log");
    expect(selectTransport({ appEnv: "local", mailpitUrl: "http://127.0.0.1:1" }).name).toBe(
      "mailpit",
    );
    expect(selectTransport({ appEnv: "staging", mailpitUrl: "http://127.0.0.1:1" }).name).toBe(
      "log",
    );
  });
});
