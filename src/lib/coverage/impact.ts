/** Pure helpers of the coverage what-if (B18, decision 22). */
import type { CoverageImpact } from "./types";

export type DayRange = { from: string; to: string };

function nextDay(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Groups sorted ISO days into ranges of consecutive days. */
export function toRanges(days: string[]): DayRange[] {
  const sorted = [...days].sort();
  const out: DayRange[] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    if (last && nextDay(last.to) === d) last.to = d;
    else out.push({ from: d, to: d });
  }
  return out;
}

export function summarizeImpact(impact: CoverageImpact) {
  return {
    causedRanges: toRanges(impact.days.filter((d) => d.breach === "caused").map((d) => d.day)),
    worsenedRanges: toRanges(impact.days.filter((d) => d.breach === "worsened").map((d) => d.day)),
    blackouts: impact.blackouts,
    team: impact.team,
  };
}

/**
 * Confirmation only for types that count against the balance, and only with caused or worsened
 * days or a key date. Sick leave and special leaves only show the panel (they cannot be denied).
 */
export function needsCoverageConfirmation(
  impact: CoverageImpact | null | undefined,
  type: { countsAgainstBalance: boolean } | null | undefined,
): boolean {
  if (!impact || !type?.countsAgainstBalance) return false;
  return impact.causedDays > 0 || impact.worsenedDays > 0 || impact.blackouts.length > 0;
}

/**
 * Approval of a B14 request (decision 23): confirm when the request causes or worsens a breach
 * or overlaps a key date. Requests are always of self-service "request" types.
 */
export function needsApprovalConfirmation(impact: CoverageImpact | null | undefined): boolean {
  if (!impact) return false;
  return impact.causedDays > 0 || impact.worsenedDays > 0 || impact.blackouts.length > 0;
}
