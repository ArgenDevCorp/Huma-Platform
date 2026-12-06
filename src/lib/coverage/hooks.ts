/** Coverage hooks (B18). Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import {
  deleteCoverageBlackoutFn,
  deleteCoverageRuleFn,
  saveCoverageBlackoutFn,
  saveCoverageRuleFn,
} from "@/lib/coverage.functions";
import {
  coverageBlackoutsQueryOptions,
  coverageCheckQueryOptions,
  coverageDayQueryOptions,
  coverageGridQueryOptions,
  coverageKeys,
  coverageRulesQueryOptions,
  requestCoverageQueryOptions,
} from "./queries";
import type { CoverageBlackoutInput, CoverageRuleInput } from "./schemas";
import type { CoverageCheckInput, CoverageGroupKind } from "./types";

/** UI gating only; the server checks again (decision 25). */
export function useCoverageAccess() {
  const access = useModuleAccess();
  const canView = access.calendar !== "none" || access.absences !== "none";
  const canSimulate =
    canView || access.absences === "edit" || access.records === "edit" || access.payroll === "edit";
  return { canView, canSimulate, canConfigure: access.absences === "edit" };
}

export function useCoverageGrid(
  from: string,
  to: string,
  kind: CoverageGroupKind,
  departmentId?: string | null,
  locationId?: string | null,
  enabled = true,
) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...coverageGridQueryOptions(orgId, from, to, kind, departmentId, locationId),
    enabled: enabled && !!orgId,
  });
}

export function useCoverageDay(
  day: string | null,
  kind: CoverageGroupKind,
  groupId: string | null,
) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...coverageDayQueryOptions(orgId, day ?? "", kind, groupId ?? ""),
    enabled: !!orgId && !!day && !!groupId,
  });
}

export function useCoverageCheck(input: CoverageCheckInput | null) {
  const { orgId } = useActiveOrg();
  const { canSimulate } = useCoverageAccess();
  return useQuery({
    ...coverageCheckQueryOptions(
      orgId,
      input ?? {
        employeeId: "",
        startOn: "",
        endOn: "",
        halfDay: "none",
        typeId: null,
        excludeAbsenceId: null,
      },
    ),
    enabled: !!orgId && !!input && canSimulate,
  });
}

export function useCoverageRules(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...coverageRulesQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useCoverageBlackouts(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...coverageBlackoutsQueryOptions(orgId), enabled: enabled && !!orgId });
}

function useInvalidate(key: "rules" | "blackouts") {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: coverageKeys[key](orgId) }),
      qc.invalidateQueries({ queryKey: coverageKeys.gridAll(orgId) }),
      qc.invalidateQueries({
        queryKey: ["people", orgId, "absences", "coverage", "check"],
      }),
    ]);
}

export function useCoverageRuleMutations() {
  const invalidate = useInvalidate("rules");
  const save = useMutation({
    mutationFn: (input: { departmentId: string; rule: CoverageRuleInput }) =>
      saveCoverageRuleFn({ data: input }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (departmentId: string) => deleteCoverageRuleFn({ data: { departmentId } }),
    onSuccess: invalidate,
  });
  return { save, remove };
}

export function useCoverageBlackoutMutations() {
  const invalidate = useInvalidate("blackouts");
  const save = useMutation({
    mutationFn: (input: { id: string | null; blackout: CoverageBlackoutInput }) =>
      saveCoverageBlackoutFn({ data: input }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteCoverageBlackoutFn({ data: { id } }),
    onSuccess: invalidate,
  });
  return { save, remove };
}

/** Coverage of a pending B14 request; takes the org explicitly (also used in the portal). */
export function useRequestCoverage(orgId: string, id: string | null, scope: "portal" | "hr") {
  return useQuery({
    ...requestCoverageQueryOptions(orgId, id ?? "", scope),
    enabled: !!orgId && !!id,
  });
}
