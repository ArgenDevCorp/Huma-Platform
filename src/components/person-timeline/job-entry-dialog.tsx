/**
 * "Add past change" (B19 decision 6) and void dialogs. Records or payroll edit only (the
 * server checks again). Warns before sending when a field has no later row and differs from
 * the current value: the server would reject it with affects_current.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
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
import { RequiredLegend, RequiredMark } from "@/components/ui/required-mark";
import { dateBoundsError } from "@/lib/date-bounds";
import { formatDate } from "@/lib/people/display";
import { Textarea } from "@/components/ui/textarea";
import { fieldsWithLaterRow, jobStateAt } from "@/lib/job-history/fold";
import { useJobHistory, useJobHistoryMutations } from "@/lib/job-history/hooks";
import type { JobEntryInput } from "@/lib/job-history/schemas";
import { JOB_FIELDS, type JobField } from "@/lib/job-history/types";
import { usePayrollModel, useOrgCatalog } from "@/lib/people/hooks";
import {
  CONTRACT_TYPES,
  WORK_MODALITIES,
  WORK_SCHEDULES,
  peopleErrorCode,
} from "@/lib/people/types";
import { useT } from "@/lib/i18n";

const ENTRY_KEY: Record<JobField, keyof JobEntryInput> = {
  position: "position",
  department_id: "departmentId",
  location_id: "locationId",
  manager_id: "managerId",
  modality: "modality",
  contract_type: "contractType",
  work_schedule: "workSchedule",
};

const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm";

export function JobEntryDialog({
  employeeId,
  hireDate,
  maxDate,
  open,
  onOpenChange,
}: {
  employeeId: string;
  hireDate: string;
  /** Yesterday or the exit date, whichever is earlier. */
  maxDate: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useT();
  const history = useJobHistory(employeeId, open);
  const { add } = useJobHistoryMutations();
  const catalog = useOrgCatalog();
  const { rows: roster } = usePayrollModel();
  const [effectiveOn, setEffectiveOn] = useState(maxDate);
  const [reason, setReason] = useState("");
  const [included, setIncluded] = useState<Set<JobField>>(new Set());
  const [values, setValues] = useState<Partial<Record<JobField, string>>>({});

  const rows = useMemo(() => history.data?.rows ?? [], [history.data]);
  const current = useMemo(() => jobStateAt(rows, "9999-12-31"), [rows]);
  const fields = [...included];
  const later = fieldsWithLaterRow(rows, effectiveOn, fields);
  const dateError = dateBoundsError(effectiveOn, { min: hireDate, max: maxDate });
  const affects = fields.filter(
    (f) => !later.includes(f) && (values[f] ?? current[f] ?? "") !== (current[f] ?? ""),
  );

  const toggle = (f: JobField) =>
    setIncluded((s) => {
      const next = new Set(s);
      if (next.has(f)) next.delete(f);
      else {
        next.add(f);
        setValues((v) => ({ ...v, [f]: v[f] ?? current[f] ?? "" }));
      }
      return next;
    });

  const submit = async () => {
    if (fields.length === 0) {
      toast.error(t("jobHistory.noFields"));
      return;
    }
    if (dateError) return;
    const entry: Record<string, string | null> = { effectiveOn, reason: reason.trim() };
    for (const f of fields) entry[ENTRY_KEY[f]] = values[f] ? values[f]! : null;
    try {
      await add.mutateAsync({ employeeId, entry: entry as JobEntryInput });
      toast.success(t("jobHistory.saved"));
      setIncluded(new Set());
      setReason("");
      onOpenChange(false);
    } catch (error) {
      toast.error(t(`people.errors.${peopleErrorCode(error)}`));
    }
  };

  const options = (f: JobField): { value: string; label: string }[] | null => {
    switch (f) {
      case "department_id":
        return catalog.departments.map((d) => ({ value: d.id, label: d.name }));
      case "location_id":
        return [
          { value: "", label: t("timeline.detail.none") },
          ...catalog.locations.map((l) => ({
            value: l.id,
            label: [l.city, l.country].filter(Boolean).join(", "),
          })),
        ];
      case "manager_id":
        return [
          { value: "", label: t("timeline.detail.none") },
          ...roster
            .filter((r) => r.id !== employeeId)
            .map((r) => ({ value: r.id, label: r.fullName })),
        ];
      case "modality":
        return WORK_MODALITIES.map((m) => ({ value: m, label: t(`timeline.values.${m}`) }));
      case "contract_type":
        return [
          { value: "", label: t("timeline.detail.none") },
          ...CONTRACT_TYPES.map((m) => ({ value: m, label: t(`timeline.values.${m}`) })),
        ];
      case "work_schedule":
        return [
          { value: "", label: t("timeline.detail.none") },
          ...WORK_SCHEDULES.map((m) => ({ value: m, label: t(`timeline.values.${m}`) })),
        ];
      default:
        return null;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("jobHistory.title")}</DialogTitle>
          <DialogDescription>{t("jobHistory.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <RequiredLegend />
          <div className="space-y-1">
            <Label htmlFor="job-entry-date" required>
              {t("jobHistory.effectiveOn")}
            </Label>
            <DateInput
              id="job-entry-date"
              min={hireDate}
              max={maxDate}
              value={effectiveOn}
              onChange={setEffectiveOn}
              rule={t("jobHistory.effectiveOnRule", {
                hire: formatDate(hireDate, t("payroll.locale")),
                max: formatDate(maxDate, t("payroll.locale")),
              })}
            />
          </div>
          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-medium">
              {t("jobHistory.fieldsLegend")}
              <RequiredMark />
            </legend>
            {JOB_FIELDS.map((f) => {
              const opts = options(f);
              const on = included.has(f);
              return (
                <div key={f} className="space-y-1">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={on} onChange={() => toggle(f)} />
                    {t(`timeline.fields.${f}`)}
                  </label>
                  {on &&
                    (opts ? (
                      <select
                        aria-label={t(`timeline.fields.${f}`)}
                        className={selectClass}
                        value={values[f] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))}
                      >
                        {opts.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        aria-label={t(`timeline.fields.${f}`)}
                        maxLength={120}
                        value={values[f] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))}
                      />
                    ))}
                </div>
              );
            })}
          </fieldset>
          <div className="space-y-1">
            <Label htmlFor="job-entry-reason" required>
              {t("jobHistory.reason")}
            </Label>
            <Textarea
              id="job-entry-reason"
              aria-required
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("jobHistory.reasonHint")}</p>
          </div>
          {affects.length > 0 && (
            <p
              role="alert"
              className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100"
            >
              {t("jobHistory.affectsCurrentWarning", {
                fields: affects.map((f) => t(`timeline.fields.${f}`)).join(", "),
              })}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("jobHistory.cancel")}
          </Button>
          <Button
            onClick={submit}
            disabled={add.isPending || !reason.trim() || fields.length === 0 || dateError !== null}
          >
            {t("jobHistory.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VoidJobEntryDialog({
  entryId,
  onClose,
}: {
  entryId: string | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const { voidEntry } = useJobHistoryMutations();
  const [reason, setReason] = useState("");
  const submit = async () => {
    if (!entryId) return;
    try {
      await voidEntry.mutateAsync({ entryId, reason: reason.trim() });
      toast.success(t("jobHistory.voided"));
      setReason("");
      onClose();
    } catch (error) {
      const code = peopleErrorCode(error);
      toast.error(
        code === "affects_current"
          ? t("jobHistory.voidAffectsCurrent")
          : t(`people.errors.${code}`),
      );
    }
  };
  return (
    <Dialog open={!!entryId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("jobHistory.voidTitle")}</DialogTitle>
          <DialogDescription>{t("jobHistory.voidDescription")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="job-void-reason" required>
            {t("jobHistory.voidReason")}
          </Label>
          <Textarea
            id="job-void-reason"
            aria-required
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t("jobHistory.reasonHint")}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("jobHistory.cancel")}
          </Button>
          <Button
            variant="destructive"
            onClick={submit}
            disabled={voidEntry.isPending || !reason.trim()}
          >
            {t("jobHistory.voidConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
