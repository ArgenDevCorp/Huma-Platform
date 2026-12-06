/**
 * Vacation rules of a self-service request (B14 decisions 8, 12 and 13). Pure, shared by the
 * portal preview, the approval panel and the public approval page, so the requester and the
 * approver see the same warnings. Warnings never block; the minimum of days does (decision 8).
 */
import type { DaySet } from "../holidays/day-set";
import { vacationWarnings, type VacationWarning } from "../labor-agreements/rules";
import type { AgreementRules } from "../labor-agreements/types";
import type { HalfDay } from "./vacation-balance";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Calendar warnings of a vacation request (decision 13): outside the window, fraction shorter
 * than the agreement minimum (hidden when the type minimum is 7 or more, because the minimum
 * already blocks it), start not on Monday and short notice.
 */
export function requestWarnings(input: {
  rules: AgreementRules;
  request: { startOn: string; endOn: string; halfDay: HalfDay };
  today: string;
  daysOff: DaySet;
  minRequestDays: number;
}): VacationWarning[] {
  const out = vacationWarnings({
    rules: input.rules,
    request: input.request,
    today: input.today,
    daysOff: input.daysOff,
  });
  return input.minRequestDays >= 7 ? out.filter((w) => w !== "fraction_short") : out;
}

/** Available days once the pending requests are taken out (decision 12). */
export function availableWithPending(balance: number, pending: number): number {
  return round2(balance - Math.max(0, pending));
}

/**
 * Over-balance rule of the portal (decision 12): with `allowNegative = false` a request that
 * takes more than what is available (pending included) is refused with `over_balance`.
 */
export function exceedsAvailable(input: {
  requested: number;
  available: number;
  allowNegative: boolean;
}): boolean {
  return !input.allowNegative && input.requested > input.available + 1e-9;
}
