/**
 * Date windows the absence RPCs accept, so the dialogs constrain the pickers and explain the rule
 * inline (DateInput) instead of failing on save with the generic "Revisá los datos ingresados.".
 * - private.absence_from_json (HR and portal): end >= start and end - start <= 366 days.
 * - private.absence_request_validate (portal): start >= hire date, end <= exit date; a request
 *   starts between today + min notice days and today + 366; a notice between today - 7 and
 *   today + 366.
 */
import { dateBoundsError } from "@/lib/date-bounds";
import { addDays } from "@/lib/org-today";

export const MAX_ABSENCE_SPAN_DAYS = 366;
export const MAX_REQUEST_LEAD_DAYS = 366;
export const NOTICE_LOOKBACK_DAYS = 7;

export type DateWindow = { min: string | null; max: string | null };

const isDate = (v: string | null | undefined): v is string => !!v && dateBoundsError(v) === null;

function later(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function earlier(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

/** Latest end date for this start; null while the start is empty or half typed. */
export function absenceEndMax(startOn: string): string | null {
  return isDate(startOn) ? addDays(startOn, MAX_ABSENCE_SPAN_DAYS) : null;
}

/** End-date window of an absence: from the start to start + 366 days. */
export function absenceEndWindow(startOn: string): DateWindow {
  return { min: isDate(startOn) ? startOn : null, max: absenceEndMax(startOn) };
}

export type PortalWindowInput = {
  kind: "request" | "notice";
  today: string;
  minNoticeDays: number;
  hireDate: string | null;
  exitDate: string | null;
  startOn: string;
};

/** Start and end windows of a portal request or notice (same rules as the server). */
export function portalRequestWindow(input: PortalWindowInput): {
  start: DateWindow;
  end: DateWindow;
} {
  const { kind, today, minNoticeDays, hireDate, exitDate, startOn } = input;
  const earliest =
    kind === "request"
      ? addDays(today, Math.max(0, minNoticeDays))
      : addDays(today, -NOTICE_LOOKBACK_DAYS);
  const start: DateWindow = {
    min: later(earliest, isDate(hireDate) ? hireDate : null),
    max: earlier(addDays(today, MAX_REQUEST_LEAD_DAYS), isDate(exitDate) ? exitDate : null),
  };
  const end: DateWindow = {
    min: isDate(startOn) ? startOn : null,
    max: earlier(absenceEndMax(startOn), isDate(exitDate) ? exitDate : null),
  };
  return { start, end };
}
