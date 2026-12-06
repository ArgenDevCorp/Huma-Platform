/**
 * Coverage query keys (decision 28). Under the absences root on purpose: `useAbsenceMutations`
 * invalidates `absenceKeys.all`, which refreshes the grid and the what-if after every absence
 * write, and the people cache drop on user change discards them too.
 */
import { queryOptions } from "@tanstack/react-query";
import {
  checkAbsenceCoverageFn,
  getCoverageDayDetailFn,
  getCoverageGridFn,
  getRequestCoverageFn,
  hrGetRequestCoverageFn,
  listCoverageBlackoutsFn,
  listCoverageRulesFn,
} from "@/lib/coverage.functions";
import type { CoverageCheckInput, CoverageGroupKind } from "./types";

export const coverageKeys = {
  all: (orgId: string) => ["people", orgId, "absences", "coverage"] as const,
  gridAll: (orgId: string) => ["people", orgId, "absences", "coverage", "grid"] as const,
  grid: (
    orgId: string,
    from: string,
    to: string,
    kind: CoverageGroupKind,
    departmentId?: string | null,
    locationId?: string | null,
  ) =>
    [
      "people",
      orgId,
      "absences",
      "coverage",
      "grid",
      from,
      to,
      kind,
      departmentId ?? null,
      locationId ?? null,
    ] as const,
  day: (orgId: string, day: string, kind: CoverageGroupKind, groupId: string) =>
    ["people", orgId, "absences", "coverage", "day", day, kind, groupId] as const,
  check: (orgId: string, i: CoverageCheckInput) =>
    [
      "people",
      orgId,
      "absences",
      "coverage",
      "check",
      i.employeeId,
      i.startOn,
      i.endOn,
      i.halfDay,
      i.typeId,
      i.excludeAbsenceId,
    ] as const,
  rules: (orgId: string) => ["people", orgId, "absences", "coverage", "rules"] as const,
  blackouts: (orgId: string) => ["people", orgId, "absences", "coverage", "blackouts"] as const,
};

export const coverageGridQueryOptions = (
  orgId: string,
  from: string,
  to: string,
  kind: CoverageGroupKind,
  departmentId?: string | null,
  locationId?: string | null,
) =>
  queryOptions({
    queryKey: coverageKeys.grid(orgId, from, to, kind, departmentId, locationId),
    queryFn: () =>
      getCoverageGridFn({
        data: {
          from,
          to,
          kind,
          departmentId: departmentId ?? undefined,
          locationId: locationId ?? undefined,
        },
      }),
    staleTime: 60_000,
  });

export const coverageDayQueryOptions = (
  orgId: string,
  day: string,
  kind: CoverageGroupKind,
  groupId: string,
) =>
  queryOptions({
    queryKey: coverageKeys.day(orgId, day, kind, groupId),
    queryFn: () => getCoverageDayDetailFn({ data: { day, kind, groupId } }),
  });

export const coverageCheckQueryOptions = (orgId: string, input: CoverageCheckInput) =>
  queryOptions({
    queryKey: coverageKeys.check(orgId, input),
    queryFn: () => checkAbsenceCoverageFn({ data: input }),
    staleTime: 30_000,
    retry: false,
  });

export const coverageRulesQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: coverageKeys.rules(orgId), queryFn: () => listCoverageRulesFn() });

export const coverageBlackoutsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: coverageKeys.blackouts(orgId),
    queryFn: () => listCoverageBlackoutsFn({ data: {} }),
  });

/**
 * Coverage of a pending B14 request (T6b). The portal key lives under the portal request root
 * (refreshed after every portal decision); the HR key under the HR root.
 */
export const requestCoverageQueryOptions = (orgId: string, id: string, scope: "portal" | "hr") =>
  queryOptions({
    queryKey:
      scope === "portal"
        ? (["portal", orgId, "absence-requests", "coverage", id] as const)
        : (["absence-requests-hr", orgId, "coverage", id] as const),
    queryFn: () =>
      scope === "portal"
        ? getRequestCoverageFn({ data: { id } })
        : hrGetRequestCoverageFn({ data: { id } }),
    retry: false,
  });
