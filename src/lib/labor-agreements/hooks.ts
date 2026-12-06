/** Labor agreements hooks (B17 T6). Must be used under the `/dashboard` route. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { absenceKeys } from "@/lib/absences/queries";
import {
  archiveLaborAgreementFn,
  assignLaborAgreementFn,
  createAgreementFromTemplateFn,
  deleteAgreementAssignmentFn,
  saveAgreementDaysFn,
  setAgreementDefaultFn,
  upsertLaborAgreementFn,
} from "@/lib/labor-agreements.functions";
import type {
  assignAgreementInput,
  saveAgreementDaysInput,
  setDefaultInput,
  upsertAgreementInput,
} from "./schemas";
import {
  agreementDaysQueryOptions,
  agreementKeys,
  agreementTemplatesQueryOptions,
  employeeRegimeQueryOptions,
  laborAgreementsQueryOptions,
} from "./queries";

/** What the caller may do with agreements (UI gating only; the server checks again). */
export function useAgreementAccess() {
  const a = useModuleAccess();
  return {
    canView: a.absences !== "none" || a.payroll !== "none" || a.records !== "none",
    canEdit: a.absences === "edit",
    canAssign: a.absences === "edit" || a.records === "edit" || a.payroll === "edit",
  };
}

export function useLaborAgreements(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...laborAgreementsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useAgreementTemplates(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...agreementTemplatesQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useAgreementDays(agreementId: string | null, year: number, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...agreementDaysQueryOptions(orgId, agreementId ?? "", year),
    enabled: enabled && !!orgId && !!agreementId,
  });
}

export function useEmployeeRegime(employeeId: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...employeeRegimeQueryOptions(orgId, employeeId),
    enabled: enabled && !!orgId && !!employeeId,
  });
}

/** Agreement writes change balances: absences and holidays caches are refreshed too. */
export function useAgreementMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: agreementKeys.all(orgId) }),
      qc.invalidateQueries({ queryKey: absenceKeys.all(orgId) }),
      qc.invalidateQueries({ queryKey: ["people", orgId, "holidays"] }),
    ]);
  const createFromTemplate = useMutation({
    mutationFn: (templateKey: string) => createAgreementFromTemplateFn({ data: { templateKey } }),
    onSuccess: invalidate,
  });
  const upsert = useMutation({
    mutationFn: (input: z.input<typeof upsertAgreementInput>) =>
      upsertLaborAgreementFn({ data: input }),
    onSuccess: invalidate,
  });
  const archive = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      archiveLaborAgreementFn({ data: input }),
    onSuccess: invalidate,
  });
  const saveDays = useMutation({
    mutationFn: (input: z.input<typeof saveAgreementDaysInput>) =>
      saveAgreementDaysFn({ data: input }),
    onSuccess: invalidate,
  });
  const assign = useMutation({
    mutationFn: (input: z.input<typeof assignAgreementInput>) =>
      assignLaborAgreementFn({ data: input }),
    onSuccess: invalidate,
  });
  const deleteAssignment = useMutation({
    mutationFn: (id: string) => deleteAgreementAssignmentFn({ data: { id } }),
    onSuccess: invalidate,
  });
  const setDefault = useMutation({
    mutationFn: (input: z.input<typeof setDefaultInput>) => setAgreementDefaultFn({ data: input }),
    onSuccess: invalidate,
  });
  return { createFromTemplate, upsert, archive, saveDays, assign, deleteAssignment, setDefault };
}
