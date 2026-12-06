/**
 * Absences query keys and queryOptions. Under the people root on purpose: the keys are
 * dropped with the people cache when the signed-in user changes (visibility depends on the
 * member's permissions), and people writes (exits, edits) refresh them.
 */
import { queryOptions } from "@tanstack/react-query";
import {
  getAbsentPanelFn,
  getVacationBalancesFn,
  listAbsenceTypesFn,
  listAbsencesFn,
  listCalendarAbsencesFn,
  previewAbsenceDaysFn,
} from "@/lib/absences.functions";
import type { AbsentPeriod, HalfDay } from "./types";

export type BalanceFilter = { page?: number; departmentId?: string | null; search?: string };

export type PreviewInput = {
  employeeId: string;
  typeId?: string;
  startOn: string;
  endOn: string;
  halfDay: HalfDay;
  absenceId?: string;
};

export const absenceKeys = {
  all: (orgId: string) => ["people", orgId, "absences"] as const,
  types: (orgId: string) => ["people", orgId, "absences", "types"] as const,
  list: (orgId: string, from: string, to: string, employeeId?: string) =>
    ["people", orgId, "absences", "list", from, to, employeeId ?? null] as const,
  balances: (orgId: string, year: number, employeeId?: string, filter: BalanceFilter = {}) =>
    [
      "people",
      orgId,
      "absences",
      "balances",
      year,
      employeeId ?? null,
      filter.page ?? 0,
      filter.departmentId ?? null,
      filter.search ?? "",
    ] as const,
  preview: (orgId: string, input: PreviewInput) =>
    ["people", orgId, "absences", "preview", input] as const,
  calendar: (orgId: string, from: string, to: string) =>
    ["people", orgId, "absences", "calendar", from, to] as const,
  /** `today` (organization timezone) is part of the key so the panel refetches after midnight. */
  panel: (orgId: string, period: AbsentPeriod, departmentId: string | null, today: string) =>
    ["people", orgId, "absences", "panel", period, departmentId, today] as const,
};

export const absenceTypesQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: absenceKeys.types(orgId), queryFn: () => listAbsenceTypesFn() });

export const absencesQueryOptions = (
  orgId: string,
  from: string,
  to: string,
  employeeId?: string,
) =>
  queryOptions({
    queryKey: absenceKeys.list(orgId, from, to, employeeId),
    queryFn: () => listAbsencesFn({ data: { from, to, employeeId } }),
  });

export const vacationBalancesQueryOptions = (
  orgId: string,
  year: number,
  employeeId?: string,
  filter: BalanceFilter = {},
) =>
  queryOptions({
    queryKey: absenceKeys.balances(orgId, year, employeeId, filter),
    queryFn: () =>
      getVacationBalancesFn({
        data: {
          year,
          employeeId,
          page: filter.page ?? 0,
          departmentId: filter.departmentId ?? undefined,
          search: filter.search || undefined,
        },
      }),
  });

export const absencePreviewQueryOptions = (orgId: string, input: PreviewInput) =>
  queryOptions({
    queryKey: absenceKeys.preview(orgId, input),
    queryFn: () => previewAbsenceDaysFn({ data: input }),
    staleTime: 30_000,
  });

export const calendarAbsencesQueryOptions = (orgId: string, from: string, to: string) =>
  queryOptions({
    queryKey: absenceKeys.calendar(orgId, from, to),
    queryFn: () => listCalendarAbsencesFn({ data: { from, to } }),
  });

export const absentPanelQueryOptions = (
  orgId: string,
  period: AbsentPeriod,
  departmentId: string | null,
  today: string,
) =>
  queryOptions({
    queryKey: absenceKeys.panel(orgId, period, departmentId, today),
    queryFn: () => getAbsentPanelFn({ data: { period, departmentId: departmentId ?? undefined } }),
  });
