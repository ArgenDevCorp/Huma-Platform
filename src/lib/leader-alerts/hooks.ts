/** Leader alerts hooks (B13 part C). Must be used under the `/dashboard` route. */
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";
import {
  getEmployeeProbationFn,
  getLeaderAlertsFn,
  saveLeaderAlertFn,
  setEmployeeProbationFn,
  setProbationMonthsFn,
} from "@/lib/leader-alerts.functions";

type SaveInput = Parameters<typeof saveLeaderAlertFn>[0]["data"];

/** Under the people root: dropped with the people cache when the signed-in user changes. */
export const leaderAlertKeys = {
  settings: (orgId: string) => ["people", orgId, "leader-alerts"] as const,
  probation: (orgId: string, employeeId: string) =>
    ["people", orgId, "leader-alerts", "probation", employeeId] as const,
};

export const leaderAlertsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: leaderAlertKeys.settings(orgId), queryFn: () => getLeaderAlertsFn() });

export function useLeaderAlerts(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...leaderAlertsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useLeaderAlertMutations() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const { t } = useT();
  const onError = (err: unknown) => toast.error(t(`people.errors.${peopleErrorCode(err)}`));
  const save = useMutation({
    mutationFn: (data: SaveInput) => saveLeaderAlertFn({ data }),
    onSuccess: (view) => {
      qc.setQueryData(leaderAlertKeys.settings(orgId), view);
      toast.success(t("leaderAlerts.saved"));
    },
    onError,
  });
  const probation = useMutation({
    mutationFn: (months: number) => setProbationMonthsFn({ data: { months } }),
    onSuccess: (view) => {
      qc.setQueryData(leaderAlertKeys.settings(orgId), view);
      toast.success(t("leaderAlerts.probation.saved"));
    },
    onError,
  });
  return { save, probation };
}

export function useEmployeeProbation(employeeId: string, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    queryKey: leaderAlertKeys.probation(orgId, employeeId),
    queryFn: () => getEmployeeProbationFn({ data: { employeeId } }),
    enabled: enabled && !!orgId,
  });
}

export function useSetEmployeeProbation(employeeId: string) {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  const { t } = useT();
  return useMutation({
    mutationFn: (date: string | null) => setEmployeeProbationFn({ data: { employeeId, date } }),
    onSuccess: (value) => {
      qc.setQueryData(leaderAlertKeys.probation(orgId, employeeId), value);
      toast.success(t("leaderAlerts.record.saved"));
    },
    onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
  });
}
