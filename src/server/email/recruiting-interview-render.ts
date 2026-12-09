import { z } from "zod";
import enEmail from "@/locales/en/email";
import esEmail from "@/locales/es/email";
import {
  interviewMailRevisionSchema,
  prepareCandidateInterviewMail,
} from "@/server/recruiting/interview-calendar";
import { escapeHtml, headerSafe, interpolate } from "./render";

export const INTERVIEW_EMAIL_KIND = "recruiting_interview";

export const preparedInterviewEmailSchema = z.object({
  from: z.object({ name: z.string(), address: z.string().email() }),
  idempotencyKey: z.string(),
  subject: z.string(),
  text: z.string(),
  html: z.string(),
  calendarAttachment: z.object({ filename: z.string(), content: z.string() }),
});

const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires";

/** Date and time in the interview's own time zone, naming the zone (review: was UTC). */
export function interviewTime(iso: string, locale: "es" | "en", timeZone?: string | null) {
  const date = new Date(iso);
  const zone = timeZone || DEFAULT_TIMEZONE;
  const options: Intl.DateTimeFormatOptions = {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: zone,
  };
  try {
    return `${new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-AR", options).format(date)} (${zone})`;
  } catch {
    return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }
}

export function renderInterviewEmail(input: unknown) {
  const revision = interviewMailRevisionSchema.parse(input);
  const c = (revision.locale === "en" ? enEmail : esEmail).recruitingInterview;
  const cancelled = revision.cancelledAt !== null;
  const rescheduled = !cancelled && revision.version > 1;
  const company = headerSafe(revision.companyName ?? "", 120);
  const job = headerSafe(revision.jobTitle ?? "", 120);
  const state = cancelled ? "cancelled" : rescheduled ? "rescheduled" : "invited";
  const subject = company ? interpolate(c.subject[state], { company }) : c.subjectNoCompany[state];
  const lines = [
    company && job ? interpolate(c.intro[state], { company, job }) : c.introNoJob[state],
    `${cancelled ? c.previousTime : c.time}: ${interviewTime(revision.startsAt, revision.locale, revision.timezone)}`,
    interpolate(c.duration, { minutes: String(revision.durationMinutes) }),
    ...(revision.location ? [`${c.location}: ${headerSafe(revision.location, 210)}`] : []),
    cancelled ? c.cancelledNote : c.calendarNote,
  ];
  const text = lines.join("\n");
  return {
    ...prepareCandidateInterviewMail(revision),
    from: { name: company ? `${company} vía HUMA` : "HUMA", address: revision.organizerEmail },
    subject,
    text,
    html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
  };
}
