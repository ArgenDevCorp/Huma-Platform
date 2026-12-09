import { z } from "zod";
import { interviewSchema, type Interview } from "@/lib/recruiting/interview-schemas";

const minute = 60_000;

function calendarDate(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function calendarIdentity(interview: Pick<Interview, "id" | "version">) {
  return {
    filename: `interview-${interview.id}.ics`,
    uid: `${interview.id}@recruiting.huma`,
    sequence: interview.version - 1,
  };
}

function eventTimes(interview: Pick<Interview, "startsAt" | "durationMinutes">) {
  const starts = new Date(interview.startsAt);
  const ends = new Date(starts.getTime() + interview.durationMinutes * minute);
  return [`DTSTART:${calendarDate(starts)}`, `DTEND:${calendarDate(ends)}`];
}

/** Local calendar export with a stable UID and the committed interview's revision. */
export function interviewCalendar(interview: Interview, now = new Date()) {
  const { filename, uid, sequence } = calendarIdentity(interview);
  return {
    filename,
    content: [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//HUMA//Recruiting//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `SEQUENCE:${sequence}`,
      `DTSTAMP:${calendarDate(now)}`,
      ...eventTimes(interview),
      "SUMMARY:Interview",
      `STATUS:${interview.cancelledAt ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  };
}

const address = z.string().trim().toLowerCase().email().max(254);
export const interviewMailRevisionSchema = interviewSchema
  .pick({
    id: true,
    startsAt: true,
    durationMinutes: true,
    version: true,
    cancelledAt: true,
  })
  .extend({
    revisionAt: z.string().datetime({ offset: true }),
    locale: z.enum(["es", "en"]),
    organizerEmail: address,
    recipientEmail: address,
    // Added after the first payloads were stored: optional so stored snapshots still parse.
    timezone: z.string().max(64).nullish(),
    companyName: z.string().max(200).nullish(),
    jobTitle: z.string().max(200).nullish(),
    location: z.string().max(210).nullish(),
  })
  .strict();

/** RFC 5545 TEXT escaping (backslash, semicolon, comma, newline). */
function calendarText(value: string) {
  return value.replace(/[\\;,]/g, (character) => `\\${character}`).replace(/\r?\n/g, "\\n");
}

function mailto(address: string): string {
  const [localPart, domain] = address.split("@");
  return `mailto:${encodeURIComponent(localPart)}@${domain}`;
}

function foldCalendarLine(line: string) {
  const encoder = new TextEncoder();
  let folded = "";
  let width = 0;
  for (const character of line) {
    const bytes = encoder.encode(character).byteLength;
    if (width + bytes > 75) {
      folded += "\r\n ";
      width = 1;
    }
    folded += character;
    width += bytes;
  }
  return folded;
}

/** Takes an immutable revision snapshot. Each recipient role must have its own delivery key. */
export function prepareCandidateInterviewMail(input: z.input<typeof interviewMailRevisionSchema>) {
  const revision = interviewMailRevisionSchema.parse(input);
  const { filename, uid, sequence } = calendarIdentity(revision);
  const cancelled = revision.cancelledAt !== null;
  const base = revision.locale === "es" ? "Entrevista" : "Interview";
  const about = [revision.jobTitle, revision.companyName].filter(Boolean).join(" · ");
  const summary = calendarText(about ? `${base}: ${about}` : base);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HUMA//Recruiting//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${cancelled ? "CANCEL" : "REQUEST"}`,
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${calendarDate(new Date(revision.revisionAt))}`,
    ...eventTimes(revision),
    `ORGANIZER:${mailto(revision.organizerEmail)}`,
    `ATTENDEE:${mailto(revision.recipientEmail)}`,
    `SUMMARY:${summary}`,
    ...(revision.location ? [`LOCATION:${calendarText(revision.location)}`] : []),
    `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  return {
    idempotencyKey: `recruiting.interview:${revision.id}:${revision.version}:candidate`,
    calendarAttachment: {
      filename,
      content: lines.map(foldCalendarLine).join("\r\n"),
    },
  };
}
