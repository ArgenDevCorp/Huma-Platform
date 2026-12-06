/**
 * Calendar warnings of a vacation request (decisions 12 and 20). They warn, never block: the law
 * allows the parties to agree otherwise. `advance`, `exceeds_balance` and `holidays_missing`
 * come from the ledger and the server.
 */
import {
  dayNumber,
  isBusinessDay,
  isoWeekday,
  nextBusinessDay,
  isoDate,
  type DaySet,
} from "../holidays/day-set";
import type { AgreementRules } from "./types";

export type VacationWarning =
  | "start_not_monday"
  | "notice_short"
  | "outside_window"
  | "fraction_short"
  | "advance"
  | "exceeds_balance"
  | "holidays_missing";

function inWindow(monthDay: string, start: string, end: string): boolean {
  return start <= end ? monthDay >= start && monthDay <= end : monthDay >= start || monthDay <= end;
}

export function vacationWarnings(input: {
  rules: Pick<
    AgreementRules,
    | "startRule"
    | "noticeDays"
    | "windowStart"
    | "windowEnd"
    | "minFractionDays"
    | "businessWeekdays"
  >;
  request: { startOn: string; endOn: string };
  today: string;
  daysOff: DaySet;
}): VacationWarning[] {
  const { rules, request } = input;
  const out: VacationWarning[] = [];
  const start = dayNumber(request.startOn);
  if (rules.startRule === "monday") {
    const monday = start - (isoWeekday(start) - 1);
    const expected = nextBusinessDay(isoDate(monday), input.daysOff, rules.businessWeekdays);
    const ok =
      (isoWeekday(start) === 1 && isBusinessDay(start, input.daysOff, rules.businessWeekdays)) ||
      expected === request.startOn;
    if (!ok) out.push("start_not_monday");
  }
  if (rules.noticeDays > 0 && start - dayNumber(input.today) < rules.noticeDays) {
    out.push("notice_short");
  }
  if (
    !inWindow(request.startOn.slice(5), rules.windowStart, rules.windowEnd) ||
    !inWindow(request.endOn.slice(5), rules.windowStart, rules.windowEnd)
  ) {
    out.push("outside_window");
  }
  if (rules.minFractionDays > 0 && dayNumber(request.endOn) - start + 1 < rules.minFractionDays) {
    out.push("fraction_short");
  }
  return out;
}
