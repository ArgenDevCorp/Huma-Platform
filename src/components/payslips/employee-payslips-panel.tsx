/** Payslips of one employee (B15 T10): period, kind, status and downloads (payslips:view). */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useT } from "@/lib/i18n";
import { useActiveOrg, useModuleAccess } from "@/lib/people/hooks";
import { downloadPayslip, payslipErrorKey } from "@/lib/payslips/hooks";
import { employeePayslipsQueryOptions } from "@/lib/payslips/queries";
import { toast } from "sonner";

export function EmployeePayslipsPanel({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const { orgId } = useActiveOrg();
  const q = useQuery(employeePayslipsQueryOptions(orgId, employeeId));
  // Evidence and paper scan carry IP and browser: payslips:edit (decision 32).
  const canEdit = useModuleAccess().payslips === "edit";
  const download = (id: string, kind: "payslip" | "evidence" | "offline") =>
    downloadPayslip(id, kind).catch((e) => toast.error(t(payslipErrorKey(e))));

  if (q.isLoading) return <Loader2 className="mx-auto size-6 animate-spin" />;
  if (q.error) {
    return (
      <Card role="alert" className="p-6 text-center text-destructive">
        {t(payslipErrorKey(q.error))}
      </Card>
    );
  }
  const rows = q.data?.rows ?? [];
  if (rows.length === 0) {
    return (
      <Card className="p-6 text-center text-muted-foreground">{t("payslips.employee.empty")}</Card>
    );
  }
  return (
    <Card className="divide-y">
      {rows.map((r) => {
        const status =
          r.itemStatus === "dispatched" ? (r.displayStatus ?? "pending") : r.itemStatus;
        return (
          <div key={r.itemId} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div>
              <Link
                to="/dashboard/payslips/$batchId"
                params={{ batchId: r.batchId }}
                className="font-medium underline-offset-4 hover:underline"
              >
                {r.label}
              </Link>
              <span className="ml-2 text-xs text-muted-foreground">
                {t(`payslips.kinds.${r.kind}`)}
              </span>
              <Badge variant="outline" className="ml-2">
                {t(`payslips.status.${status}`)}
              </Badge>
            </div>
            {r.recipientId && (
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => download(r.recipientId!, "payslip")}
                >
                  {t("payslips.actions.download")}
                </Button>
                {canEdit && r.hasEvidence && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => download(r.recipientId!, "evidence")}
                  >
                    {t("payslips.actions.evidence")}
                  </Button>
                )}
                {canEdit && r.hasOffline && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => download(r.recipientId!, "offline")}
                  >
                    {t("payslips.actions.paper")}
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
}
