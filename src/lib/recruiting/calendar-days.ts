/**
 * Calendar days between two instants in a time zone (default: the browser's), so "ayer" means
 * the previous calendar day and not "24 to 48 hours ago".
 */
export function calendarDayDiff(from: Date, to: Date, timeZone?: string): number {
  const day = (date: Date) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone,
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"));
  };
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** Whole calendar days an application has been in its current stage (0 = entered today). */
export function daysInStage(enteredAt: string, now = new Date(), timeZone?: string): number {
  const entered = new Date(enteredAt);
  if (Number.isNaN(entered.getTime())) return 0;
  return Math.max(0, calendarDayDiff(entered, now, timeZone));
}
