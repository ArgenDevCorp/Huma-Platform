import type { Interview } from "@/lib/recruiting/interview-schemas";

const minute = 60_000;

function calendarDate(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

/** Local calendar export with a stable UID and the committed interview's revision. */
export function interviewCalendar(interview: Interview, now = new Date()) {
  const starts = new Date(interview.startsAt);
  const ends = new Date(starts.getTime() + interview.durationMinutes * minute);
  return {
    filename: `interview-${interview.id}.ics`,
    content: [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//HUMA//Recruiting//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:${interview.id}@recruiting.huma`,
      `SEQUENCE:${interview.version - 1}`,
      `DTSTAMP:${calendarDate(now)}`,
      `DTSTART:${calendarDate(starts)}`,
      `DTEND:${calendarDate(ends)}`,
      "SUMMARY:Interview",
      `STATUS:${interview.cancelledAt ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  };
}
