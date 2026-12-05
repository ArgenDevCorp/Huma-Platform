/**
 * Date ranges of the Inicio absent panel, computed from the organization's "today" (its
 * timezone, `orgToday`). Weeks run Monday to Sunday.
 */
import { addDays } from "@/lib/org-today";
import type { AbsentPeriod } from "./types";

/** Monday of the week of an ISO date. */
export function weekStart(iso: string): string {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

export function absentPeriodRange(
  period: AbsentPeriod,
  today: string,
): { from: string; to: string } {
  if (period === "today") return { from: today, to: today };
  const monday = weekStart(today);
  const from = period === "week" ? monday : addDays(monday, 7);
  return { from, to: addDays(from, 6) };
}
