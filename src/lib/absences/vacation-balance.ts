/**
 * Day helpers of B13's yearly balance (docs/plan/B13-personas.md, decision 23). The balance
 * itself moved to the ledger by period of B17 (src/lib/absences/period-balance.ts and
 * src/lib/labor-agreements/*); what stays here is still used by the absence list (`absenceDays`)
 * and by the entitlement (`wholeYears`).
 */

export type HalfDay = "none" | "start" | "end" | "both";

export type BalanceAbsence = {
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  countsAgainstBalance: boolean;
};

const DAY_MS = 86_400_000;

function toUtc(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

/** Inclusive calendar days between two ISO dates. */
export function calendarDays(startOn: string, endOn: string): number {
  return Math.round((toUtc(endOn) - toUtc(startOn)) / DAY_MS) + 1;
}

/** Monday-to-Friday days between two ISO dates, inclusive (0 if end < start). */
export function weekdaysBetween(startOn: string, endOn: string): number {
  const start = toUtc(startOn);
  const end = toUtc(endOn);
  if (end < start) return 0;
  const total = Math.round((end - start) / DAY_MS) + 1;
  const full = Math.floor(total / 7);
  let count = full * 5;
  const startDow = new Date(start).getUTCDay();
  for (let i = 0; i < total % 7; i++) {
    const dow = (startDow + i) % 7;
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

/** Days an absence takes from the balance: calendar days minus 0.5 per half day. */
export function absenceDays(a: Pick<BalanceAbsence, "startOn" | "endOn" | "halfDay">): number {
  const days = calendarDays(a.startOn, a.endOn);
  const half = a.halfDay === "both" ? 1 : a.halfDay === "none" ? 0 : 0.5;
  return Math.max(0.5, days - half);
}

/** Whole years between `hireDate` and `onDate` (birthday-style, Feb 29 → Feb 28 or Mar 1). */
export function wholeYears(hireDate: string, onDate: string): number {
  const [hy, hm, hd] = hireDate.split("-").map(Number);
  const [y, m, d] = onDate.split("-").map(Number);
  let years = y - hy;
  if (m < hm || (m === hm && d < hd)) years--;
  return Math.max(0, years);
}

/**
 * B14 decision 8: HR may load fewer days than the type minimum per request (it is a portal
 * rule), but the dialog warns and asks to confirm. `min = 0` means no minimum.
 */
export function checkAgainstMinimum(
  days: number,
  minRequestDays: number,
): { below: boolean; days: number; min: number } {
  const min = Math.max(0, minRequestDays || 0);
  return { below: min > 0 && days > 0 && days < min, days, min };
}
