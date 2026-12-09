import { describe, expect, it, vi } from "vitest";
import {
  formatFrom,
  mailpitTransport,
  MAX_CALENDAR_ATTACHMENT_BYTES,
  RESEND_ENDPOINT,
  resendTransport,
  safeReplyTo,
  selectTransport,
  type OutgoingEmail,
} from "./transport";

const mail: OutgoingEmail = {
  outboxId: "o1",
  kind: "invitation",
  from: {
    name: 'Acme "SA" <x>\r\n vía HUMA',
    address: "no-reply@mail.sekai.com.ar",
  },
  to: "ana@sekai.com.ar",
  replyTo: "rrhh@acme.com",
  subject: "s",
  html: "<p>h</p>",
  text: "t",
  idempotencyKey: "invitation:1:1",
};

const res = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function calendarContent(sequence: number, summary = "Entrevista de selección") {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `METHOD:${sequence === 2 ? "CANCEL" : "REQUEST"}`,
    "BEGIN:VEVENT",
    "UID:interview-123@recruiting.huma",
    `SEQUENCE:${sequence}`,
    `SUMMARY:${summary}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

function decodeBase64(content: string) {
  return new TextDecoder().decode(Uint8Array.from(atob(content), (value) => value.charCodeAt(0)));
}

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
    expect(body).not.toHaveProperty("attachments");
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
    expect(out).toEqual({
      ok: false,
      permanent: false,
      code: "provider_network",
    });
  });
});

describe("calendar attachment", () => {
  it("keeps the Resend payload and key stable across retries", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(res(503))
      .mockResolvedValueOnce(res(200, { id: "re_ics" }));
    const transport = resendTransport("k", fetchMock);
    const content = calendarContent(0);
    const message = {
      ...mail,
      calendarAttachment: { filename: "interview.ics", content },
    };
    expect(await transport.send(message)).toMatchObject({
      ok: false,
      permanent: false,
    });
    expect(await transport.send(message)).toEqual({
      ok: true,
      messageId: "re_ics",
    });
    const first = fetchMock.mock.calls[0][1];
    const second = fetchMock.mock.calls[1][1];
    expect(second?.body).toBe(first?.body);
    expect(new Headers(first?.headers).get("Idempotency-Key")).toBe(mail.idempotencyKey);
    expect(new Headers(second?.headers).get("Idempotency-Key")).toBe(mail.idempotencyKey);
    const [attachment] = JSON.parse(String(first?.body)).attachments;
    expect(attachment).toMatchObject({
      filename: "interview.ics",
      content_type: "text/calendar; charset=utf-8; method=REQUEST",
    });
    expect(decodeBase64(attachment.content)).toBe(content);
  });

  it("preserves the UID and sequence of local Mailpit calendar revisions", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => res(200, { ID: "i" }));
    const transport = mailpitTransport("http://127.0.0.1:8025", fetchMock);
    for (const sequence of [0, 1, 2]) {
      const content = calendarContent(sequence);
      expect(
        await transport.send({
          ...mail,
          idempotencyKey: `interview:123:${sequence}`,
          calendarAttachment: { filename: "interview.ics", content },
        }),
      ).toEqual({ ok: true, messageId: "mailpit-i" });
      const [url, init] = fetchMock.mock.calls[sequence];
      expect(url).toBe("http://127.0.0.1:8025/api/v1/send");
      const body = JSON.parse(String(init?.body));
      expect(body.Headers["Idempotency-Key"]).toBe(`interview:123:${sequence}`);
      const [attachment] = body.Attachments;
      expect(attachment).toMatchObject({
        Filename: "interview.ics",
        ContentType: `text/calendar; charset=utf-8; method=${sequence === 2 ? "CANCEL" : "REQUEST"}`,
      });
      expect(decodeBase64(attachment.Content)).toBe(content);
      expect(content).toContain("UID:interview-123@recruiting.huma");
      expect(content).toContain(`SEQUENCE:${sequence}`);
    }
  });

  it("omits attachments from a standard Mailpit message", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(res(200, { ID: "i" }));
    await mailpitTransport("http://127.0.0.1:8025", fetchMock).send(mail);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).not.toHaveProperty("Attachments");
  });

  it.each([
    { filename: "bad\r\nname.ics", content: calendarContent(0) },
    { filename: "interview.pdf", content: calendarContent(0) },
    { filename: "interview.ics", content: "not a calendar" },
    {
      filename: "interview.ics",
      content: calendarContent(0, "é".repeat(MAX_CALENDAR_ATTACHMENT_BYTES / 2)),
    },
  ])(
    "rejects invalid or oversized calendars before calling providers",
    async (calendarAttachment) => {
      const fetchMock = vi.fn<typeof fetch>();
      for (const transport of [
        resendTransport("k", fetchMock),
        mailpitTransport("http://127.0.0.1:8025", fetchMock),
      ]) {
        expect(await transport.send({ ...mail, calendarAttachment })).toEqual({
          ok: false,
          permanent: true,
          code: "invalid_calendar_attachment",
        });
      }
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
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
