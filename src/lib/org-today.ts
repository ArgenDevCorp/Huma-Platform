/**
 * The organization's timezone defines "today" on both sides (design 6.2). Server code uses
 * `orgToday(ctx.timezone)`; SQL uses `private.org_today(org)`.
 */
export const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires";

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** YYYY-MM-DD of `now` in `timeZone`. Falls back to the default zone if the name is invalid. */
export function orgToday(timeZone: string, now: Date = new Date()): string {
  try {
    return formatter(timeZone).format(now);
  } catch {
    return formatter(DEFAULT_TIMEZONE).format(now);
  }
}

/** Adds `n` days to an ISO date (UTC-noon arithmetic, immune to DST). */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Milliseconds until the date in `timeZone` changes (at least 1 s, at most 25 h). */
export function msUntilNextOrgDay(timeZone: string, now: Date = new Date()): number {
  const today = orgToday(timeZone, now);
  // Step forward in minutes until the formatted date changes; bounded and cheap.
  let lo = now.getTime();
  let hi = lo + 25 * 60 * 60 * 1000;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (orgToday(timeZone, new Date(mid)) === today) lo = mid;
    else hi = mid;
  }
  return Math.max(1000, hi - now.getTime());
}

/**
 * First instant (UTC) of the date `iso` in `timeZone`: `created_at < orgDayStart(tz, D + 1)`
 * means "on or before D" in the organization's calendar.
 */
export function orgDayStart(timeZone: string, iso: string): Date {
  const midnight = Date.parse(`${iso}T00:00:00Z`);
  // Every zone is within UTC-12..UTC+14, so the local day starts inside this window.
  let lo = midnight - 15 * 60 * 60 * 1000; // still the previous date everywhere
  let hi = midnight + 15 * 60 * 60 * 1000; // already `iso` (or later) everywhere
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (orgToday(timeZone, new Date(mid)) < iso) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}
