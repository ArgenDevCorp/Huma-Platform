/** Absences hooks. Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveOrg, useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import {
  addBalanceAdjustmentFn,
  archiveAbsenceTypeFn,
  attachAbsenceProofFn,
  cancelAbsenceFn,
  createAbsenceFn,
  updateAbsenceFn,
  upsertAbsenceTypeFn,
} from "@/lib/absences.functions";
import { toFormData } from "@/lib/files/to-form-data";
import { filesKeys } from "@/lib/files/queries";
import {
  absenceKeys,
  absenceTypesQueryOptions,
  absencesQueryOptions,
  absentPanelQueryOptions,
  calendarAbsencesQueryOptions,
  vacationBalancesQueryOptions,
} from "./queries";
import type { AbsenceInput, AbsenceTypeInput } from "./schemas";
import type { AbsentPeriod } from "./types";

/** What the caller may do in the module (UI gating only; the server checks again). */
export function useAbsenceAccess() {
  const access = useModuleAccess();
  const canView = access.absences !== "none";
  const canWrite =
    access.absences === "edit" || access.records === "edit" || access.payroll === "edit";
  return {
    canView,
    // Writers need absences:view to list types and absences (RLS), decision 17 + T2.
    canWrite: canView && canWrite,
    canManageTypes: access.absences === "edit",
    canAdjust: canView && (access.absences === "edit" || access.payroll === "edit"),
    canDownloadProof: access.records !== "none",
  };
}

export function useAbsenceTypes(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...absenceTypesQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useAbsences(from: string, to: string, employeeId?: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...absencesQueryOptions(orgId, from, to, employeeId),
    enabled: enabled && !!orgId,
  });
}

export function useVacationBalances(year: number, employeeId?: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...vacationBalancesQueryOptions(orgId, year, employeeId),
    enabled: enabled && !!orgId,
  });
}

export function useCalendarAbsences(from: string, to: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...calendarAbsencesQueryOptions(orgId, from, to),
    enabled: enabled && !!orgId,
  });
}

export function useAbsentPanel(period: AbsentPeriod, departmentId: string | null, enabled = true) {
  const { orgId } = useActiveOrg();
  const today = useOrgToday();
  return useQuery({
    ...absentPanelQueryOptions(orgId, period, departmentId, today),
    enabled: enabled && !!orgId,
  });
}

function useInvalidateAbsences() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: absenceKeys.all(orgId) });
}

export function useAbsenceMutations() {
  const invalidate = useInvalidateAbsences();
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (absence: AbsenceInput) => createAbsenceFn({ data: { absence } }),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; version: number; absence: AbsenceInput }) =>
      updateAbsenceFn({ data: input }),
    onSuccess: invalidate,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => cancelAbsenceFn({ data: { id } }),
    onSuccess: invalidate,
  });
  const attachProof = useMutation({
    mutationFn: (input: { absenceId: string; employeeId: string; name: string; file: File }) =>
      attachAbsenceProofFn({
        data: toFormData(
          { absenceId: input.absenceId, employeeId: input.employeeId, name: input.name },
          input.file,
        ),
      }),
    onSuccess: async (_d, input) => {
      await Promise.all([
        invalidate(),
        qc.invalidateQueries({ queryKey: filesKeys.employee(orgId, input.employeeId) }),
      ]);
    },
  });
  const adjust = useMutation({
    mutationFn: (input: { employeeId: string; year: number; days: number; reason: string }) =>
      addBalanceAdjustmentFn({ data: input }),
    onSuccess: invalidate,
  });
  return { create, update, cancel, attachProof, adjust };
}

export function useAbsenceTypeMutations() {
  const invalidate = useInvalidateAbsences();
  const upsert = useMutation({
    mutationFn: (input: { id: string | null; type: AbsenceTypeInput }) =>
      upsertAbsenceTypeFn({ data: input }),
    onSuccess: invalidate,
  });
  const archive = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) => archiveAbsenceTypeFn({ data: input }),
    onSuccess: invalidate,
  });
  return { upsert, archive };
}
