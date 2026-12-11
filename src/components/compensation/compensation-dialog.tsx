/** Record a salary change (B19 part B). The server seals the amount; nothing is logged. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clampDate, dateBoundsError } from "@/lib/date-bounds";
import { addDays } from "@/lib/org-today";
import { useCompensationMutations } from "@/lib/compensation/hooks";
import {
  COMPENSATION_PERIODS,
  COMPENSATION_REASONS,
  type Compensation,
  type CompensationPeriod,
  type CompensationReason,
} from "@/lib/compensation/types";
import { peopleErrorCode } from "@/lib/people/types";
import { useT } from "@/lib/i18n";

const CURRENCIES = ["ARS", "USD", "EUR"];
const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm";

export function CompensationDialog({
  employeeId,
  hireDate,
  exitDate,
  today,
  last,
  open,
  onOpenChange,
}: {
  employeeId: string;
  hireDate: string;
  exitDate: string | null;
  today: string;
  last: Compensation | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useT();
  const { record } = useCompensationMutations();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(last?.currency ?? "ARS");
  const [period, setPeriod] = useState<CompensationPeriod>(last?.period ?? "monthly");
  const [reason, setReason] = useState<CompensationReason>(last ? "raise" : "hire");

  const normalized = amount.trim().replace(",", ".");
  const amountOk = /^\d{1,12}(\.\d{1,2})?$/.test(normalized) && Number(normalized) > 0;
  const currencyOk = /^[A-Z]{3}$/.test(currency);
  // Same bounds as record_compensation: from the hire date to the exit date or a year ahead.
  const yearAhead = addDays(today, 366);
  const maxDate = exitDate && exitDate < yearAhead ? exitDate : yearAhead;
  // Today, moved into the range: the hire date for an upcoming hire, the exit date for someone
  // who already left (so the dialog never opens showing a date error).
  const [effectiveOn, setEffectiveOn] = useState(() =>
    clampDate(today, { min: hireDate, max: maxDate }),
  );
  const dateOk = dateBoundsError(effectiveOn, { min: hireDate, max: maxDate }) === null;

  const submit = async () => {
    if (!amountOk) return toast.error(t("compensation.dialog.invalidAmount"));
    if (!currencyOk) return toast.error(t("compensation.dialog.invalidCurrency"));
    if (!dateOk) return;
    try {
      await record.mutateAsync({
        employeeId,
        entry: { effectiveOn, amount: normalized, currency, period, reason },
      });
      toast.success(t("compensation.dialog.saved"));
      setAmount("");
      onOpenChange(false);
    } catch (error) {
      toast.error(t(`people.errors.${peopleErrorCode(error)}`));
    }
  };

  const isOther = !CURRENCIES.includes(currency);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("compensation.dialog.title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="comp-amount" required>
              {t("compensation.dialog.amount")}
            </Label>
            <Input
              id="comp-amount"
              aria-required
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              aria-invalid={amount !== "" && !amountOk}
              onChange={(e) => setAmount(e.target.value)}
            />
            {amount !== "" && !amountOk && (
              <p className="text-xs text-destructive">{t("compensation.dialog.invalidAmount")}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="comp-currency" required>
                {t("compensation.dialog.currency")}
              </Label>
              <select
                id="comp-currency"
                className={selectClass}
                value={isOther ? "other" : currency}
                onChange={(e) => setCurrency(e.target.value === "other" ? "" : e.target.value)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="other">{t("compensation.dialog.otherCurrency")}</option>
              </select>
              {isOther && (
                <Input
                  aria-label={t("compensation.dialog.otherCurrency")}
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                />
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="comp-period">{t("compensation.dialog.period")}</Label>
              <select
                id="comp-period"
                className={selectClass}
                value={period}
                onChange={(e) => setPeriod(e.target.value as CompensationPeriod)}
              >
                {COMPENSATION_PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {t(`compensation.periods.${p}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="comp-reason">{t("compensation.dialog.reason")}</Label>
            <select
              id="comp-reason"
              className={selectClass}
              value={reason}
              onChange={(e) => setReason(e.target.value as CompensationReason)}
            >
              {COMPENSATION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(`compensation.reasons.${r}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="comp-date" required>
              {t("compensation.dialog.effectiveOn")}
            </Label>
            <DateInput
              id="comp-date"
              min={hireDate}
              max={maxDate}
              value={effectiveOn}
              onChange={setEffectiveOn}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("compensation.dialog.cancel")}
          </Button>
          <Button
            onClick={submit}
            disabled={record.isPending || !amountOk || !currencyOk || !dateOk}
          >
            {t("compensation.dialog.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
