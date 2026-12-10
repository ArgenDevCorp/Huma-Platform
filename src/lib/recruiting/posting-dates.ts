import { DEFAULT_TIMEZONE } from "@/lib/org-today";

/** "12 de marzo" in the organization's time zone (invalid zones fall back to the default). */
export function formatPostingDate(date: Date, lang: string, timeZone: string): string {
  const locale = lang === "en" ? "en-US" : "es-AR";
  const options = { day: "numeric", month: "long" } as const;
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: DEFAULT_TIMEZONE }).format(date);
  }
}

/** closes_at is the first instant after the last day that accepts applications: show that day. */
export function closingDay(closesAt: string, lang: string, timeZone: string): string {
  return formatPostingDate(new Date(Date.parse(closesAt) - 1), lang, timeZone);
}
