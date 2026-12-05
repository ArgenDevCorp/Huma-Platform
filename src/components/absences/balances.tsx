/** Vacation balances (decision 23) and the manual adjustment dialog. */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SlidersHorizontal } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import { useAbsenceAccess, useAbsenceMutations } from "@/lib/absences/hooks";
import type { BalanceAdjustment, EmployeeVacationBalance } from "@/lib/absences/types";
import { peopleErrorCode } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import { formatDays } from "./shared";

export function BalanceTable({
  balances,
  adjustments,
  showEmployee = true,
}: {
  balances: EmployeeVacationBalance[];
  adjustments: BalanceAdjustment[];
  showEmployee?: boolean;
}) {
  const { t, lang } = useT();
  const { canAdjust } = useAbsenceAccess();
  const [adjusting, setAdjusting] = useState<EmployeeVacationBalance | null>(null);

  if (balances.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {t("absences.balances.empty")}
      </p>
    );
  }
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
              {showEmployee && (
                <th className="sticky left-0 bg-card py-2 pr-3 font-semibold">
                  {t("absences.balances.employee")}
                </th>
              )}
              <th className="py-2 pr-3 font-semibold">{t("absences.balances.seniority")}</th>
              <th className="py-2 pr-3 text-right font-semibold">
                {t("absences.balances.entitlement")}
              </th>
              <th className="py-2 pr-3 text-right font-semibold">
                {t("absences.balances.adjustments")}
              </th>
              <th className="py-2 pr-3 text-right font-semibold">{t("absences.balances.used")}</th>
              <th className="py-2 pr-3 text-right font-semibold">
                {t("absences.balances.balance")}
              </th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.employeeId} className="border-b">
                {showEmployee && (
                  <td className="sticky left-0 bg-card py-2 pr-3">
                    <div className="font-medium">{b.employeeName}</div>
                    <div className="text-xs text-muted-foreground">{b.departmentName}</div>
                  </td>
                )}
                <td className="py-2 pr-3 whitespace-nowrap">
                  {t("absences.balances.years", { count: b.seniorityYears })}
                  {b.proportional && (
                    <Badge variant="outline" className="ml-2">
                      {t("absences.balances.proportional")}
                    </Badge>
                  )}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {formatDays(b.entitlement, lang)}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {formatDays(b.adjustments, lang, true)}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{formatDays(b.used, lang)}</td>
                <td
                  className={cn(
                    "py-2 pr-3 text-right font-semibold tabular-nums",
                    b.balance < 0 && "text-destructive",
                  )}
                >
                  {formatDays(b.balance, lang)}
                </td>
                <td className="py-2 text-right">
                  {canAdjust && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`${t("absences.balances.adjust")} · ${b.employeeName}`}
                      onClick={() => setAdjusting(b)}
                    >
                      <SlidersHorizontal className="mr-1 h-4 w-4" aria-hidden />
                      {t("absences.balances.adjust")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t("absences.balances.assumptions")}</p>
      <AdjustDialog
        balance={adjusting}
        adjustments={adjustments.filter((a) => a.employeeId === adjusting?.employeeId)}
        onClose={() => setAdjusting(null)}
      />
    </>
  );
}

function AdjustDialog({
  balance,
  adjustments,
  onClose,
}: {
  balance: EmployeeVacationBalance | null;
  adjustments: BalanceAdjustment[];
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const { adjust } = useAbsenceMutations();
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDays("");
    setReason("");
    setError(null);
  }, [balance]);

  const parsed = Number(days.trim().replace(",", "."));
  const validDays = days.trim() !== "" && Number.isFinite(parsed) && parsed !== 0;

  const submit = () => {
    if (!balance || adjust.isPending) return;
    const n = parsed;
    if (
      !Number.isFinite(n) ||
      n === 0 ||
      !Number.isInteger(n * 2) ||
      Math.abs(n) > 365 ||
      !reason.trim()
    ) {
      setError(t("absences.adjust.invalid"));
      return;
    }
    adjust.mutate(
      { employeeId: balance.employeeId, year: balance.year, days: n, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t("absences.adjust.saved"));
          onClose();
        },
        onError: (err) => setError(t(`people.errors.${peopleErrorCode(err)}`)),
      },
    );
  };

  return (
    <Dialog open={balance !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("absences.adjust.title")}</DialogTitle>
          <DialogDescription>
            {balance ? `${balance.employeeName} · ${balance.year}` : ""}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="adjust-days">{t("absences.adjust.days")}</Label>
            <Input
              id="adjust-days"
              inputMode="decimal"
              placeholder={t("absences.adjust.daysPlaceholder")}
              value={days}
              onChange={(e) => {
                setDays(e.target.value);
                setError(null);
              }}
            />
            {balance && (
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {validDays
                  ? t("absences.adjust.preview", {
                      balance: formatDays(balance.balance, lang),
                      result: formatDays(Math.round((balance.balance + parsed) * 10) / 10, lang),
                    })
                  : t("absences.adjust.current", { balance: formatDays(balance.balance, lang) })}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adjust-reason">{t("absences.adjust.reason")}</Label>
            <Input
              id="adjust-reason"
              maxLength={200}
              placeholder={t("absences.adjust.reasonPlaceholder")}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
            />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {t("absences.adjust.history")}
            </p>
            {adjustments.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("absences.adjust.none")}</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {adjustments.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <span className="truncate">{a.reason}</span>
                    <span className="tabular-nums">{formatDays(a.days, lang, true)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("absences.form.cancel")}
            </Button>
            <Button type="submit" disabled={adjust.isPending}>
              {t("absences.adjust.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
