import { z } from "zod";
import {
  interviewMailRevisionSchema,
  prepareCandidateInterviewMail,
} from "@/server/recruiting/interview-calendar";
import { escapeHtml } from "./render";

export const INTERVIEW_EMAIL_KIND = "recruiting_interview";

export const preparedInterviewEmailSchema = z.object({
  from: z.object({ name: z.string(), address: z.string().email() }),
  idempotencyKey: z.string(),
  subject: z.string(),
  text: z.string(),
  html: z.string(),
  calendarAttachment: z.object({ filename: z.string(), content: z.string() }),
});

export function renderInterviewEmail(input: unknown) {
  const revision = interviewMailRevisionSchema.parse(input);
  const cancelled = revision.cancelledAt !== null;
  const rescheduled = !cancelled && revision.version > 1;
  const subject =
    revision.locale === "en"
      ? cancelled
        ? "Interview cancelled"
        : rescheduled
          ? "Interview rescheduled"
          : "Interview invitation"
      : cancelled
        ? "Entrevista cancelada"
        : rescheduled
          ? "Entrevista reprogramada"
          : "Invitación a entrevista";
  const starts = new Date(revision.startsAt).toISOString().slice(0, 16).replace("T", " ");
  const prior = cancelled
    ? revision.locale === "en"
      ? "Previous time"
      : "Horario anterior"
    : revision.locale === "en"
      ? "Interview time"
      : "Horario de la entrevista";
  const text = `${subject}.\n${prior}: ${starts} UTC (${revision.durationMinutes} min).`;
  return {
    ...prepareCandidateInterviewMail(revision),
    from: { name: "HUMA", address: revision.organizerEmail },
    subject,
    text,
    html: `<p>${escapeHtml(text).replace("\n", "<br>")}</p>`,
  };
}
