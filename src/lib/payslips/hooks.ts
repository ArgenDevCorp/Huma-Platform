/** Payslip hooks (B15). Mutations invalidate the whole `payslips` root of the organization. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { downloadPayslipFileFn, exportPayslipBatchCsvFn } from "@/lib/payslips.functions";
import { payslipErrorCode } from "./types";
import { payslipsFeatureQueryOptions, payslipsKeys } from "./queries";

/** Module on in this environment and readable by the user (menu and screens). */
export function usePayslipsAvailable(): { enabled: boolean; canView: boolean; canEdit: boolean } {
  const { orgId } = useActiveOrg();
  const access = useModuleAccess();
  const canView = access.payslips !== "none";
  const feature = useQuery({ ...payslipsFeatureQueryOptions(orgId), enabled: canView });
  return {
    enabled: feature.data?.enabled === true,
    canView,
    canEdit: access.payslips === "edit",
  };
}

/** Generic mutation that refreshes every payslip query of the org on success. */
export function usePayslipMutation<I, O>(fn: (input: I) => Promise<O>) {
  const { orgId } = useActiveOrg();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: payslipsKeys.all(orgId) }),
  });
}

/** i18n key of an error (`payslips.errors.<code>`). */
export function payslipErrorKey(error: unknown): string {
  return `payslips.errors.${payslipErrorCode(error)}`;
}

export async function downloadPayslip(
  recipientId: string,
  kind: "payslip" | "evidence" | "offline",
): Promise<void> {
  const { url } = await downloadPayslipFileFn({ data: { recipientId, kind } });
  // Signed URL on the Supabase origin with attachment disposition (B3).
  window.location.assign(url);
}

export async function downloadPayslipCsv(batchId: string): Promise<void> {
  const { csv, fileName } = await exportPayslipBatchCsvFn({ data: { batchId } });
  const blob = new Blob([String.fromCharCode(0xfeff), csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
