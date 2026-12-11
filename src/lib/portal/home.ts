/**
 * Portal home dashboard helpers (pure): greeting by the org's local hour, localized dates,
 * tenure, relative day counts, the unified "Requiere tu acción" list and initials.
 */
import type { MyRequest } from "@/lib/absence-requests/types";
import type { PortalOnboardingTask } from "./tasks";

export type Lang = "es" | "en";
const locale = (lang: Lang) => (lang === "en" ? "en-US" : "es-AR");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Hour (0–23) in the org's time zone. */
export function orgHour(timeZone: string, now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone })
    .formatToParts(now)
    .find((p) => p.type === "hour")?.value;
  const n = Number(h);
  return Number.isFinite(n) ? n % 24 : now.getUTCHours();
}

export type DayPart = "morning" | "afternoon" | "evening";

/** 5–11 morning, 12–19 afternoon, otherwise evening ("Buenos días / tardes / noches"). */
export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 20) return "afternoon";
  return "evening";
}

/** "jueves, 11 de diciembre" / "Thursday, December 11" for an ISO day. */
export function longDate(iso: string, lang: Lang): string {
  if (!ISO.test(iso)) return iso;
  return new Intl.DateTimeFormat(locale(lang), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

/** "11 dic" / "Dec 11" (no year) for compact lists. */
export function shortDay(iso: string, lang: Lang): string {
  if (!ISO.test(iso)) return iso;
  return new Intl.DateTimeFormat(locale(lang), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

/** "25 dic" in the current year, "25 dic 2027" otherwise (team lists). */
export function dayInYear(iso: string, lang: Lang, year: number): string {
  if (!ISO.test(iso)) return iso;
  if (Number(iso.slice(0, 4)) === year) return shortDay(iso, lang);
  return new Intl.DateTimeFormat(locale(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

/** ISO day of a timestamp in the org's time zone (a 22:00 ART submission stays on its day). */
export function orgDay(timestamp: string, timeZone: string): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return timestamp.slice(0, 10);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone,
    }).format(d);
  } catch {
    return timestamp.slice(0, 10);
  }
}

/** First working day after an absence ends: skips weekends and the given non-working days. */
export function returnDay(endOn: string, nonWorking: ReadonlySet<string> = new Set()): string {
  if (!ISO.test(endOn)) return endOn;
  let d = new Date(`${endOn}T12:00:00Z`);
  for (let i = 0; i < 31; i++) {
    d = new Date(d.getTime() + 86400000);
    const iso = d.toISOString().slice(0, 10);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !nonWorking.has(iso)) return iso;
  }
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (ISO days; negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  if (!ISO.test(from) || !ISO.test(to)) return 0;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/** Completed years and months from the hire date to today (null before the hire date). */
export function tenure(hireDate: string, today: string): { years: number; months: number } | null {
  if (!ISO.test(hireDate) || !ISO.test(today) || hireDate > today) return null;
  const [hy, hm, hd] = hireDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let months = (ty - hy) * 12 + (tm - hm) - (td < hd ? 1 : 0);
  if (months < 0) months = 0;
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** "IM" for Ignacio Morales (first letters of first and last name). */
export function initials(firstName: string, lastName = ""): string {
  const a = [...firstName.trim()][0] ?? "";
  const b = [...lastName.trim()][0] ?? "";
  return `${a}${b}`.toUpperCase() || "?";
}

/** "AD" for "Acme Demo" (up to two words). */
export function orgInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => [...w][0])
      .join("")
      .toUpperCase() || "?"
  );
}

export type ActionItem =
  | { kind: "approvals"; count: number }
  | { kind: "task"; task: PortalOnboardingTask; days: number | null }
  | { kind: "request"; request: MyRequest; days: number };

/**
 * "Requiere tu acción": approvals first, then onboarding tasks by due date (overdue first, no
 * date last), then my own requests waiting for a decision (oldest first). `days` is due − today
 * for tasks and today − submitted for requests.
 */
export function actionItems(
  input: {
    pendingApprovals: number;
    tasks: readonly PortalOnboardingTask[];
    requests: readonly MyRequest[];
  },
  today: string,
  timeZone = "UTC",
): ActionItem[] {
  const out: ActionItem[] = [];
  if (input.pendingApprovals > 0) out.push({ kind: "approvals", count: input.pendingApprovals });
  const tasks = [...input.tasks].sort((a, b) => {
    if (a.due && b.due) return a.due.localeCompare(b.due) || a.title.localeCompare(b.title);
    if (a.due) return -1;
    if (b.due) return 1;
    return a.hireDate.localeCompare(b.hireDate) || a.title.localeCompare(b.title);
  });
  for (const task of tasks)
    out.push({ kind: "task", task, days: task.due ? daysBetween(today, task.due) : null });
  const pending = input.requests
    .filter((r) => r.status === "pending")
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  for (const request of pending)
    out.push({
      kind: "request",
      request,
      days: Math.max(0, daysBetween(orgDay(request.submittedAt, timeZone), today)),
    });
  return out;
}

/** "hoy" / "ayer" / "hace 3 días" / "en 2 días" for a day offset from today (negative = past). */
export function relativeDays(offset: number, lang: Lang): string {
  return new Intl.RelativeTimeFormat(locale(lang), { numeric: "auto" }).format(offset, "day");
}
