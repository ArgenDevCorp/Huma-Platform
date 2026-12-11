/** Salary history (B19 part B). payroll:edit only; informative, never the legal payroll book. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCompensationMutations, useCompensations } from "@/lib/compensation/hooks";
import { formatMoney, formatPercent, percentChange } from "@/lib/compensation/money";
import type { Compensation } from "@/lib/compensation/types";
import { formatDate } from "@/lib/people/display";
import { peopleErrorCode } from "@/lib/people/types";
import { useT } from "@/lib/i18n";
import { CompensationDialog } from "./compensation-dialog";

export function CompensationPanel({ employeeId }: { employeeId: string }) {
  const { t, lang } = useT();
  const q = useCompensations(employeeId);
  const [recording, setRecording] = useState(false);
  const [voiding, setVoiding] = useState<Compensation | null>(null);

  if (q.isLoading)
    return <p className="text-sm text-muted-foreground">{t("compensation.loading")}</p>;
  if (q.isError || !q.data)
    return (
      <Card role="alert" className="p-4 text-sm text-destructive">
        {peopleErrorCode(q.error) === "encryption_unavailable"
          ? t("compensation.unavailable")
          : t("compensation.error")}
      </Card>
    );

  const { rows, hireDate, exitDate, today } = q.data;
  const live = rows
    .filter((r) => !r.voidedAt)
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
  const current = live.find((r) => r.effectiveFrom <= today) ?? null;

  return (
    <div className="space-y-4">
      <Card className="space-y-2 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-xs text-muted-foreground">{t("compensation.current")}</h3>
            <p className="text-lg font-semibold">
              {current
                ? `${formatMoney(current.amount, current.currency, lang)} · ${t(`compensation.periods.${current.period}`)}`
                : t("compensation.none")}
            </p>
          </div>
          <Button size="sm" onClick={() => setRecording(true)}>
            {t("compensation.record")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("compensation.informative")}</p>
      </Card>
      {live.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">{t("compensation.history")}</caption>
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2">{t("compensation.columns.effectiveFrom")}</th>
                <th className="p-2">{t("compensation.columns.amount")}</th>
                <th className="p-2">{t("compensation.columns.period")}</th>
                <th className="p-2">{t("compensation.columns.reason")}</th>
                <th className="p-2">{t("compensation.columns.change")}</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {live.map((r, i) => {
                const pct = percentChange(live[i + 1] ?? null, r);
                return (
                  <tr key={r.id} className="border-t">
                    <td className="p-2 whitespace-nowrap">
                      {formatDate(r.effectiveFrom, lang)}
                      {r.effectiveFrom > today && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({t("compensation.scheduled")})
                        </span>
                      )}
                      {r.effectiveFrom < hireDate && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({t("compensation.beforeHire")})
                        </span>
                      )}
                    </td>
                    <td className="p-2 whitespace-nowrap">
                      {formatMoney(r.amount, r.currency, lang)}
                    </td>
                    <td className="p-2">{t(`compensation.periods.${r.period}`)}</td>
                    <td className="p-2">{t(`compensation.reasons.${r.reason}`)}</td>
                    <td className="p-2">
                      {pct == null
                        ? "—"
                        : t("compensation.percent", { value: formatPercent(pct, lang) })}
                    </td>
                    <td className="p-2 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setVoiding(r)}
                      >
                        {t("compensation.void.action")}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <CompensationDialog
        employeeId={employeeId}
        hireDate={hireDate}
        exitDate={exitDate}
        today={today}
        last={current ?? live[0] ?? null}
        open={recording}
        onOpenChange={setRecording}
      />
      <VoidCompensationDialog entry={voiding} onClose={() => setVoiding(null)} />
    </div>
  );
}

function VoidCompensationDialog({
  entry,
  onClose,
}: {
  entry: Compensation | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const { voidEntry } = useCompensationMutations();
  const [reason, setReason] = useState("");
  const submit = async () => {
    if (!entry) return;
    try {
      await voidEntry.mutateAsync({ id: entry.id, reason: reason.trim() });
      toast.success(t("compensation.void.done"));
      setReason("");
      onClose();
    } catch (error) {
      toast.error(t(`people.errors.${peopleErrorCode(error)}`));
    }
  };
  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("compensation.void.title")}</DialogTitle>
          <DialogDescription>{t("jobHistory.voidDescription")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="comp-void-reason" required>
            {t("compensation.void.reason")}
          </Label>
          <Textarea
            id="comp-void-reason"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("compensation.dialog.cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={voidEntry.isPending || !reason.trim()}
            onClick={submit}
          >
            {t("compensation.void.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
