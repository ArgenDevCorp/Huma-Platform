/** Vacation balances by period (B17 T7) and the manual adjustment dialog. */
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
import type {
  BalanceAdjustment,
  BalancePeriod,
  EmployeeVacationBalance,
} from "@/lib/absences/types";
import type { AdjustmentKind } from "@/lib/labor-agreements/types";
import { peopleErrorCode } from "@/lib/people/types";
import { cn } from "@/lib/utils";
import { formatDay, formatDays, NativeSelect } from "./shared";

/** One row of the table: a person and one of their periods. */
export type BalanceRow = { person: EmployeeVacationBalance; period: BalancePeriod | null };

const ADJUST_KINDS: readonly AdjustmentKind[] = ["correction", "carryover", "opening"];

function PeriodMarks({ row }: { row: BalanceRow }) {
  const { t, lang } = useT();
  const p = row.period;
  const marks: { key: string; text: string; tone?: "warn" }[] = [];
  if (p?.proportional) marks.push({ key: "prop", text: t("absences.ledger.proportional") });
  if (p && p.usedInAdvance > 0) marks.push({ key: "adv", text: t("absences.ledger.advance") });
  if (p?.agreementNeedsReview)
    marks.push({ key: "rev", text: t("absences.ledger.agreementReview"), tone: "warn" });
  if (p?.autoCarryoverSuppressed)
    marks.push({ key: "carry", text: t("absences.ledger.noAutoCarry") });
  if (p && p.expiring > 0 && p.expiresOn)
    marks.push({
      key: "exp",
      text: t("absences.ledger.expiring", {
        days: formatDays(p.expiring, lang),
        date: formatDay(p.expiresOn, lang),
      }),
      tone: "warn",
    });
  if (p?.holidaysMissing)
    marks.push({ key: "hol", text: t("absences.ledger.holidaysMissing"), tone: "warn" });
  if (row.person.contractWarning)
    marks.push({ key: "ct", text: t("absences.ledger.contractReview"), tone: "warn" });
  if (marks.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {marks.map((m) => (
        <Badge
          key={m.key}
          variant="outline"
          className={cn("font-normal", m.tone === "warn" && "border-amber-500 text-amber-700")}
        >
          {m.text}
        </Badge>
      ))}
    </div>
  );
}

export function BalanceTable({
  rows,
  adjustments,
  showEmployee = true,
  ledgerStartYear,
  ledgerSpan,
}: {
  rows: BalanceRow[];
  adjustments: BalanceAdjustment[];
  showEmployee?: boolean;
  ledgerStartYear?: number;
  ledgerSpan?: number;
}) {
  const { t, lang } = useT();
  const { canAdjust } = useAbsenceAccess();
  const [adjusting, setAdjusting] = useState<BalanceRow | null>(null);

  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {t("absences.balances.empty")}
      </p>
    );
  }
  const unit = (u: BalancePeriod["unit"]) => t(`absences.ledger.units.${u}`);
  return (
    <>
      {ledgerSpan !== undefined && ledgerSpan > 8 && ledgerStartYear !== undefined && (
        <p className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
          {t("absences.ledger.longSpan", { year: ledgerStartYear, count: ledgerSpan })}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
              {showEmployee && (
                <th className="sticky left-0 bg-card py-2 pr-3 font-semibold">
                  {t("absences.balances.employee")}
                </th>
              )}
              <th className="py-2 pr-3 font-semibold">{t("absences.ledger.period")}</th>
              <th className="py-2 pr-3 text-right font-semibold">{t("absences.ledger.balance")}</th>
              <th className="py-2 pr-3 font-semibold whitespace-nowrap">
                {t("absences.ledger.expiresOn")}
              </th>
              <th className="py-2 pr-3 font-semibold">{t("absences.ledger.agreement")}</th>
              <th className="py-2 pr-3 font-semibold">{t("absences.ledger.unit")}</th>
              <th className="py-2 pr-3 text-right font-semibold">
                {t("absences.ledger.entitlement")}
              </th>
              <th className="py-2 pr-3 text-right font-semibold">{t("absences.ledger.carry")}</th>
              <th className="py-2 pr-3 text-right font-semibold">
                {t("absences.ledger.adjustments")}
              </th>
              <th className="py-2 pr-3 text-right font-semibold">{t("absences.ledger.used")}</th>
              <th className="py-2 pr-3 text-right font-semibold">{t("absences.ledger.expired")}</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const p = row.period;
              return (
                <tr key={`${row.person.employeeId}-${p?.year ?? "none"}`} className="border-b">
                  {showEmployee && (
                    <td className="sticky left-0 bg-card py-2 pr-3 align-top">
                      <div className="font-medium">{row.person.employeeName}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.person.departmentName}
                      </div>
                    </td>
                  )}
                  {!p ? (
                    <td colSpan={10} className="py-2 pr-3 text-muted-foreground">
                      {t("absences.ledger.noPeriod")}
                      <PeriodMarks row={row} />
                    </td>
                  ) : (
                    <>
                      <td className="py-2 pr-3 align-top whitespace-nowrap">
                        <div className="font-medium">{p.year}</div>
                        <div className="text-xs text-muted-foreground">
                          {t("absences.balances.years", { count: p.seniorityYears })} ·{" "}
                          {t(`absences.ledger.status.${p.status}`)}
                        </div>
                        <PeriodMarks row={row} />
                      </td>
                      <td
                        className={cn(
                          "py-2 pr-3 text-right align-top font-semibold tabular-nums",
                          p.balance < 0 && "text-destructive",
                        )}
                      >
                        {formatDays(p.balance, lang)}
                      </td>
                      <td className="py-2 pr-3 align-top whitespace-nowrap">
                        {p.expiresOn ? formatDay(p.expiresOn, lang) : "—"}
                      </td>
                      <td className="py-2 pr-3 align-top">
                        {p.agreementName ?? t("absences.ledger.noAgreement")}
                      </td>
                      <td className="py-2 pr-3 align-top">{unit(p.unit)}</td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {formatDays(p.entitlement, lang)}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums whitespace-nowrap">
                        {p.carriedIn
                          ? `${formatDays(p.carriedIn.days, lang)} ${unit(p.carriedIn.unit)}`
                          : "—"}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {formatDays(p.adjustments, lang, true)}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {formatDays(p.used + p.usedFromCarry, lang)}
                      </td>
                      <td className="py-2 pr-3 text-right align-top tabular-nums">
                        {formatDays(p.expired, lang)}
                      </td>
                    </>
                  )}
                  <td className="py-2 text-right align-top">
                    {canAdjust && p && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`${t("absences.balances.adjust")} · ${row.person.employeeName} · ${p.year}`}
                        onClick={() => setAdjusting(row)}
                      >
                        <SlidersHorizontal className="mr-1 h-4 w-4" aria-hidden />
                        {t("absences.balances.adjust")}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t("absences.assumptionsByAgreement")}</p>
      <AdjustDialog
        row={adjusting}
        adjustments={adjustments.filter(
          (a) =>
            a.employeeId === adjusting?.person.employeeId && a.year === adjusting?.period?.year,
        )}
        onClose={() => setAdjusting(null)}
      />
    </>
  );
}

function AdjustDialog({
  row,
  adjustments,
  onClose,
}: {
  row: BalanceRow | null;
  adjustments: BalanceAdjustment[];
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const { adjust } = useAbsenceMutations();
  const [days, setDays] = useState("");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<AdjustmentKind>("correction");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDays("");
    setReason("");
    setKind("correction");
    setError(null);
  }, [row]);

  const period = row?.period ?? null;
  const parsed = Number(days.trim().replace(",", "."));
  const validDays = days.trim() !== "" && Number.isFinite(parsed) && parsed !== 0;

  const submit = () => {
    if (!row || !period || adjust.isPending) return;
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
      {
        employeeId: row.person.employeeId,
        year: period.year,
        days: n,
        reason: reason.trim(),
        kind,
      },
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
    <Dialog open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("absences.adjust.title")}</DialogTitle>
          <DialogDescription>
            {row && period ? `${row.person.employeeName} · ${period.year}` : ""}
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
            <Label htmlFor="adjust-kind" required>
              {t("absences.adjustKind.label")}
            </Label>
            <NativeSelect
              id="adjust-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as AdjustmentKind)}
            >
              {ADJUST_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`absences.adjustKind.${k}`)}
                </option>
              ))}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">{t(`absences.adjustKind.${kind}Help`)}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adjust-days" required>
              {t("absences.adjust.days")}
            </Label>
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
            {period && (
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {validDays
                  ? t("absences.adjust.preview", {
                      balance: formatDays(period.balance, lang),
                      result: formatDays(Math.round((period.balance + parsed) * 10) / 10, lang),
                    })
                  : t("absences.adjust.current", { balance: formatDays(period.balance, lang) })}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adjust-reason" required>
              {t("absences.adjust.reason")}
            </Label>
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
                    <span className="truncate">
                      {a.reason}{" "}
                      <span className="text-xs text-muted-foreground">
                        ({t(`absences.adjustKind.${a.kind}`)})
                      </span>
                    </span>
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
