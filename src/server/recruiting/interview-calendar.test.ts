import { describe, expect, it } from "vitest";
import { interviewCalendar, prepareCandidateInterviewMail } from "./interview-calendar";

const first = {
  id: "10000000-0000-4000-8000-000000000001",
  startsAt: "2030-01-10T09:00:00-03:00",
  durationMinutes: 45,
  cancelledAt: null,
  version: 1,
  revisionAt: "2030-01-09T12:00:00Z",
  locale: "es",
  organizerEmail: "organizer@example.invalid",
  recipientEmail: "review+candidate@example.invalid",
} as const;

describe("interview mail calendar", () => {
  it("produces identical bytes and key from the same committed snapshot", () => {
    const mail = prepareCandidateInterviewMail(first);
    expect(prepareCandidateInterviewMail(structuredClone(first))).toEqual(mail);
    expect(mail.calendarAttachment.content).toContain("DTSTAMP:20300109T120000Z\r\n");
    expect(mail.calendarAttachment.content).toContain("DTSTART:20300110T120000Z\r\n");
    expect(mail.calendarAttachment.content).toContain("DTEND:20300110T124500Z\r\n");
    expect(mail.calendarAttachment.content).toContain("METHOD:REQUEST\r\n");
    expect(mail.calendarAttachment.content).toContain(
      "ATTENDEE:mailto:review%2Bcandidate@example.invalid\r\n",
    );
  });

  it("reschedules and cancels one appointment with increasing sequences", () => {
    const updated = {
      ...first,
      startsAt: "2030-01-10T10:30:00-03:00",
      revisionAt: "2030-01-09T16:00:00Z",
      version: 2,
    };
    const cancelled = {
      ...updated,
      version: 3,
      revisionAt: "2030-01-10T09:00:00Z",
      cancelledAt: "2030-01-10T09:00:00Z",
    };
    const local = interviewCalendar({
      id: first.id,
      startsAt: first.startsAt,
      durationMinutes: first.durationMinutes,
      version: 1,
      interviewerUserId: null,
      timezone: "America/Argentina/Buenos_Aires",
      canReadPeerEvaluations: false,
      cancelledAt: null,
    });
    const uid = local.content.split("\r\n").find((line) => line.startsWith("UID:"));
    const messages = [first, updated, cancelled].map(prepareCandidateInterviewMail);
    for (const [index, { calendarAttachment, idempotencyKey }] of messages.entries()) {
      expect(calendarAttachment.filename).toBe(local.filename);
      expect(calendarAttachment.content).toContain(uid);
      expect(calendarAttachment.content).toContain(`SEQUENCE:${index}\r\n`);
      expect(idempotencyKey).toBe(`recruiting.interview:${first.id}:${index + 1}:candidate`);
    }
    expect(messages[1].calendarAttachment.content).toContain("DTSTART:20300110T133000Z\r\n");
    expect(messages[2].calendarAttachment.content).toContain("METHOD:CANCEL\r\n");
    expect(messages[2].calendarAttachment.content).toContain("STATUS:CANCELLED\r\n");
  });

  it("folds long lines and rejects line breaks in calendar addresses", () => {
    const organizerEmail = `${"a".repeat(60)}@example.invalid`;
    const { calendarAttachment } = prepareCandidateInterviewMail({
      ...first,
      organizerEmail,
    });
    expect(calendarAttachment.content.replaceAll("\r\n ", "")).toContain(
      `ORGANIZER:mailto:${organizerEmail}\r\n`,
    );
    for (const line of calendarAttachment.content.split("\r\n")) {
      expect(new TextEncoder().encode(line).byteLength).toBeLessThanOrEqual(75);
    }
    expect(() =>
      prepareCandidateInterviewMail({
        ...first,
        organizerEmail: "organizer@example.invalid\r\nATTENDEE:mailto:other@example.invalid",
      }),
    ).toThrow();
  });
});

describe("interview mail content", () => {
  it("shows the time in the interview's zone with company, vacancy and location", async () => {
    const { renderInterviewEmail } = await import("@/server/email/recruiting-interview-render");
    const mail = renderInterviewEmail({
      ...first,
      timezone: "America/Argentina/Buenos_Aires",
      companyName: "Acme, S.A.",
      jobTitle: "Analista; datos",
      location: "Córdoba, Argentina",
    });
    expect(mail.subject).toBe("Entrevista con Acme, S.A.");
    expect(mail.from.name).toBe("Acme, S.A. vía HUMA");
    expect(mail.text).toContain("Analista; datos");
    expect(mail.text).toContain("9:00");
    expect(mail.text).toContain("(America/Argentina/Buenos_Aires)");
    expect(mail.text).toContain("Lugar: Córdoba, Argentina");
    expect(mail.text).not.toContain("UTC");
    expect(mail.calendarAttachment.content).toContain("LOCATION:Córdoba\\, Argentina");
    expect(mail.calendarAttachment.content.replace(/\r\n /g, "")).toContain(
      "SUMMARY:Entrevista: Analista\\; datos · Acme\\, S.A.",
    );
  });

  it("keeps rendering stored snapshots without the new fields, in English", async () => {
    const { renderInterviewEmail } = await import("@/server/email/recruiting-interview-render");
    const mail = renderInterviewEmail({ ...first, locale: "en", version: 2 });
    expect(mail.subject).toBe("Your interview was rescheduled");
    expect(mail.from.name).toBe("HUMA");
  });
});
