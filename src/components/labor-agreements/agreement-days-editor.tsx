/** Union days of an agreement by year (decision 23): proposed from the template, HR confirms. */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dateBoundsError } from "@/lib/date-bounds";
import { useT } from "@/lib/i18n";
import { useAgreementDays, useAgreementMutations } from "@/lib/labor-agreements/hooks";
import type { AgreementDayRow, AgreementListItem } from "@/lib/labor-agreements/types";
import { useOrgToday } from "@/lib/people/hooks";
import { peopleErrorCode } from "@/lib/people/types";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm disabled:opacity-60";

export function AgreementDaysEditor({
  agreement,
  canEdit,
  onClose,
}: {
  agreement: AgreementListItem | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const today = useOrgToday();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const days = useAgreementDays(agreement?.id ?? null, year, agreement !== null);
  const { saveDays } = useAgreementMutations();
  const [rows, setRows] = useState<AgreementDayRow[]>([]);
  useEffect(() => {
    if (days.data) setRows(days.data.days);
  }, [days.data]);
  const disabled = !canEdit || saveDays.isPending;
  const set = (i: number, patch: Partial<AgreementDayRow>) =>
    setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <Dialog open={agreement !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t(canEdit ? "laborAgreements.days.title" : "laborAgreements.days.titleView")}
          </DialogTitle>
          <DialogDescription>{agreement?.name}</DialogDescription>
        </DialogHeader>
        <div className="max-w-[8rem] space-y-1.5">
          <Label htmlFor="agr-days-year">{t("laborAgreements.days.year")}</Label>
          <select
            id="agr-days-year"
            className={selectClass}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {Array.from({ length: 4 }, (_, i) => Number(today.slice(0, 4)) - 1 + i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        {days.data?.proposed && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            {t("laborAgreements.days.proposed")}
          </p>
        )}
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("laborAgreements.days.empty")}</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r, i) => (
              <li
                key={i}
                className="grid grid-cols-1 gap-2 rounded-md border p-2 sm:grid-cols-[9rem_1fr_9rem_auto]"
              >
                <DateInput
                  id={`agr-day-${i}`}
                  aria-label={t("laborAgreements.days.date")}
                  min={`${year}-01-01`}
                  max={`${year}-12-31`}
                  value={r.onDate}
                  disabled={disabled}
                  onChange={(onDate) => set(i, { onDate })}
                />
                <Input
                  aria-label={t("laborAgreements.days.name")}
                  aria-required
                  maxLength={120}
                  value={r.name}
                  disabled={disabled}
                  onChange={(e) => set(i, { name: e.target.value })}
                />
                <select
                  aria-label={t("laborAgreements.days.kind")}
                  className={selectClass}
                  value={r.kind}
                  disabled={disabled}
                  onChange={(e) => set(i, { kind: e.target.value as AgreementDayRow["kind"] })}
                >
                  <option value="holiday">{t("holidays.kind.holiday")}</option>
                  <option value="non_working">{t("holidays.kind.nonWorking")}</option>
                </select>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t("laborAgreements.days.remove")}
                  disabled={disabled}
                  onClick={() => setRows((x) => x.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 self-start"
            disabled={disabled || rows.length >= 20}
            onClick={() =>
              setRows((x) => [...x, { onDate: `${year}-01-01`, name: "", kind: "holiday" }])
            }
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> {t("laborAgreements.days.add")}
          </Button>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("laborAgreements.editor.cancel")}
          </Button>
          {canEdit && agreement && (
            <Button
              type="button"
              disabled={
                disabled ||
                rows.some(
                  (r) =>
                    !r.name.trim() ||
                    dateBoundsError(r.onDate, { min: `${year}-01-01`, max: `${year}-12-31` }) !==
                      null,
                )
              }
              onClick={() =>
                saveDays.mutate(
                  {
                    agreementId: agreement.id,
                    year,
                    days: rows.map((r) => ({ ...r, name: r.name.trim() })),
                  },
                  {
                    onSuccess: () => {
                      toast.success(t("laborAgreements.days.saved"));
                      onClose();
                    },
                    onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
                  },
                )
              }
            >
              {t("laborAgreements.days.save")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
