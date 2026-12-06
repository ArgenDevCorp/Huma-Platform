/**
 * Pure timeline assembly (B19 T6): ordering, the no-duplicates rule with pre-B19 events
 * (decision 18) and the derived milestones (probation end, work anniversaries).
 */
import { yearlyDate } from "@/lib/people-events";
import type { TimelineItem } from "./types";

/** Keys of profile_updated that belong to the job history (never shown as profile data). */
export const PROFILE_JOB_KEYS = ["modality", "contract_type", "work_schedule"] as const;

/**
 * Decision 18: legacy *_changed events (and profile job keys) count as job_changed only when
 * written before the employee's baseline (pre-B19). Without a baseline, they are all legacy.
 */
export function isLegacyJobEvent(createdAt: string, baselineRecordedAt: string | null): boolean {
  return baselineRecordedAt === null || createdAt < baselineRecordedAt;
}

/** upcoming = effective after today; upcoming first, then on desc, then at desc. */
export function sortTimeline(items: TimelineItem[], today: string): TimelineItem[] {
  return items
    .map((i) => ({ ...i, upcoming: i.on > today }))
    .sort((a, b) => {
      if (a.upcoming !== b.upcoming) return a.upcoming ? -1 : 1;
      if (a.on !== b.on) return a.on < b.on ? 1 : -1;
      const at = a.at ?? "";
      const bt = b.at ?? "";
      if (at !== bt) return at < bt ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

/** YYYY-MM-DD plus `months`, clamped to the month end like Postgres date + interval. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * Probation end = coalesce(probation_end_on, hire_date + probation_months) for contract
 * employee or null (same rule as private.leader_milestone_on); none with 0 months and no date.
 */
export function probationEnd(e: {
  hireDate: string;
  probationEndOn: string | null;
  probationMonths: number;
  contractType: string | null;
}): string | null {
  if (e.contractType !== null && e.contractType !== "employee") return null;
  if (e.probationEndOn) return e.probationEndOn;
  if (e.probationMonths > 0) return addMonths(e.hireDate, e.probationMonths);
  return null;
}

export function derivedMilestones(
  e: {
    id: string;
    hireDate: string;
    exitDate: string | null;
    probationEndOn: string | null;
    probationMonths: number;
    contractType: string | null;
  },
  today: string,
): TimelineItem[] {
  const out: TimelineItem[] = [];
  const base = { at: null, actorName: null, actor: null, upcoming: false } as const;
  const end = probationEnd(e);
  if (end && end <= today) {
    out.push({
      ...base,
      id: `milestone:probation:${e.id}`,
      kind: "probation_end",
      on: end,
      data: { kind: "probation_end" },
    });
  }
  const limit = e.exitDate && e.exitDate < today ? e.exitDate : today;
  const hireYear = Number(e.hireDate.slice(0, 4));
  for (let year = hireYear + 1; ; year += 1) {
    const on = yearlyDate(e.hireDate, year);
    if (on > limit) break;
    out.push({
      ...base,
      id: `milestone:anniversary:${year}`,
      kind: "work_anniversary",
      on,
      data: { kind: "work_anniversary", years: year - hireYear },
    });
  }
  return out;
}
