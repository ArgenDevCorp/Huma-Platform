/** Manual assignment picker with search (decision 22). Names only: never CUIL nor mails. */
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import type { PayslipEmployeeOption } from "@/lib/payslips/types";

export function EmployeePicker({
  open,
  onOpenChange,
  options,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  options: PayslipEmployeeOption[];
  onPick: (o: PayslipEmployeeOption) => void;
}) {
  const { t } = useT();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return options
      .filter(
        (o) =>
          !term ||
          o.fullName.toLowerCase().includes(term) ||
          String(o.fileNumber ?? "").includes(term),
      )
      .slice(0, 100);
  }, [options, q]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("payslips.review.pickTitle")}</DialogTitle>
          <DialogDescription>{t("payslips.review.pickHint")}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("payslips.review.pickSearch")}
          aria-label={t("payslips.review.pickSearch")}
        />
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {list.length === 0 && (
            <p className="p-4 text-center text-sm text-muted-foreground">
              {t("payslips.review.pickEmpty")}
            </p>
          )}
          {list.map((o) => (
            <Button
              key={o.employeeId}
              variant="ghost"
              className="h-auto w-full justify-between py-2 text-left"
              disabled={!o.eligible}
              onClick={() => {
                onPick(o);
                onOpenChange(false);
              }}
            >
              <span>
                <span className="font-medium">{o.fullName}</span>
                <span className="ml-2 text-xs text-muted-foreground">
                  {o.fileNumber !== null ? `#${o.fileNumber}` : ""} {o.departmentName ?? ""}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {!o.hasEmail ? t("payslips.warnings.no_email") : ""}
                {o.stage === "exited" ? ` ${t("payslips.warnings.exited")}` : ""}
              </span>
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
