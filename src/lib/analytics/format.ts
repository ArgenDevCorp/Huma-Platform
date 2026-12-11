// Number and date formats of the analytics page and its PDF / CSV report, in the reader's
// language ("es-AR": 1,4 and 31/08/2026; "en-US": 1.4 and 08/31/2026).

/** Number locale of a UI language. */
export const analyticsLocale = (lang: string) => (lang === "en" ? "en-US" : "es-AR");

/** A number with at most one decimal, in `locale` (1.25 → "1,3" in es-AR). */
export function formatDecimal(n: number, locale: string): string {
  return n.toLocaleString(locale, { maximumFractionDigits: 1 });
}

/** An ISO day (YYYY-MM-DD) as a short numeric date in `locale`, never shifted by time zones. */
export function formatDay(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

/**
 * Width (px) of the background behind a data label of `text` at 11 px: the payroll line's
 * labels sit on a pill so they never fuse with the bar labels under them.
 */
export function labelPillWidth(text: string): number {
  return Math.ceil(text.length * 6.6) + 8;
}
