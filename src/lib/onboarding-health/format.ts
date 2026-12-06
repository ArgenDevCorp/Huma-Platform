/** Pure helpers of the onboarding health panel (B20 T7). */
import { toCsv } from "@/lib/csv";
import type { OnboardingHealth } from "./types";

export function formatPct(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)}%`;
}

export function formatDays(value: number | null): string {
  return value === null ? "—" : String(Math.round(value * 10) / 10);
}

/**
 * Aggregated CSV (decision 6: never answers or comments; cells neutralized by `toCsv`). The
 * per-person rows carry process data only: name, area, day, overdue tasks, buddy and pulse
 * statuses. The signal never goes to the CSV.
 */
export function healthCsv(h: OnboardingHealth, labels: Record<string, string>): string {
  const rows: unknown[][] = [
    [
      labels.name,
      labels.department,
      labels.hireDate,
      labels.day,
      labels.overdue,
      labels.buddy,
      labels.pulses,
    ],
    ...h.people.map((p) => [
      p.name,
      p.departmentName ?? "",
      p.hireDate,
      p.day,
      p.overdueCount,
      p.buddyName ?? "",
      p.pulses.map((x) => `${x.audience}:${x.offsetDays}:${x.status}`).join(" "),
    ]),
  ];
  return toCsv(rows);
}
