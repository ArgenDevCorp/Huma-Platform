/**
 * Create / edit an absence (decision 20). No diagnosis field: the notes carry a health-data
 * warning and the optional proof goes to the employee record through the B3 layer.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { useAbsenceMutations, useDebounced, usePreviewAbsenceDays } from "@/lib/absences/hooks";
import { HALF_DAYS, type Absence, type AbsenceType, type HalfDay } from "@/lib/absences/types";
import { checkAgainstMinimum } from "@/lib/absences/vacation-balance";
import { absenceEndWindow } from "@/lib/absences/date-window";
import { dateBoundsError } from "@/lib/date-bounds";
import { peopleErrorCode } from "@/lib/people/types";
import { ALLOWED_FILE_TYPES } from "@/lib/files/limits";
import { useCoverageCheck } from "@/lib/coverage/hooks";
import { needsCoverageConfirmation } from "@/lib/coverage/impact";
import type { CoverageCheckInput } from "@/lib/coverage/types";
import { CoverageImpact } from "@/components/coverage/coverage-impact";
import { absenceTypeLabel, formatDay, formatDays, NativeSelect } from "./shared";

type ConfirmReason = "balance" | "coverage" | "minimum";

const PROOF_ACCEPT = (["pdf", "png", "jpeg", "webp"] as const)
  .flatMap((t) => [
    ALLOWED_FILE_TYPES[t].mime,
    ...ALLOWED_FILE_TYPES[t].extensions.map((e) => `.${e}`),
  ])
  .join(",");

export type EmployeeOption = { id: string; name: string };

export function AbsenceDialog({
  open,
  onOpenChange,
  absence,
  employees,
  types,
  fixedEmployeeId,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Absence to edit; null/undefined creates one. */
  absence?: Absence | null;
  employees: EmployeeOption[];
  types: AbsenceType[];
  /** Record tab: the person is fixed. */
  fixedEmployeeId?: string;
  defaultDate: string;
}) {
  const { t, lang } = useT();
  const { create, update, attachProof } = useAbsenceMutations();
  const [employeeId, setEmployeeId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [startOn, setStartOn] = useState(defaultDate);
  const [endOn, setEndOn] = useState(defaultDate);
  const [halfDay, setHalfDay] = useState<HalfDay>("none");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReasons, setConfirmReasons] = useState<ConfirmReason[]>([]);
  const [coverageInput, setCoverageInput] = useState<CoverageCheckInput | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmployeeId(absence?.employeeId ?? fixedEmployeeId ?? "");
    setTypeId(absence?.typeId ?? "");
    setStartOn(absence?.startOn ?? defaultDate);
    setEndOn(absence?.endOn ?? defaultDate);
    setHalfDay(absence?.halfDay ?? "none");
    setNotes(absence?.notes ?? "");
    setFile(null);
    setError(null);
    setConfirmReasons([]);
  }, [open, absence, fixedEmployeeId, defaultDate]);

  const selectable = types.filter((ty) => !ty.archived || ty.id === absence?.typeId);
  const selectedType = types.find((ty) => ty.id === typeId);
  const singleDay = startOn === endOn;
  const halfDayOptions = HALF_DAYS.filter((h) => !(singleDay && h === "both"));
  const effectiveHalfDay: HalfDay = singleDay && halfDay === "both" ? "none" : halfDay;
  // Same window as private.absence_from_json: end from the start up to start + 366 days.
  const endWindow = absenceEndWindow(startOn);
  const validRange =
    dateBoundsError(startOn) === null && dateBoundsError(endOn, endWindow) === null;
  const countsBalance = Boolean(selectedType?.countsAgainstBalance);
  // Server preview (B17 decision 20), debounced 300 ms: days with unit, days off and warnings.
  const previewInput = useDebounced(
    open && employeeId && validRange
      ? {
          employeeId,
          typeId: typeId || undefined,
          startOn,
          endOn,
          halfDay: effectiveHalfDay,
          absenceId: absence?.id,
        }
      : null,
    300,
  );
  const preview = usePreviewAbsenceDays(previewInput);
  const previewCurrent =
    previewInput &&
    previewInput.employeeId === employeeId &&
    previewInput.startOn === startOn &&
    previewInput.endOn === endOn &&
    previewInput.halfDay === effectiveHalfDay &&
    previewInput.typeId === (typeId || undefined)
      ? preview.data
      : undefined;
  const requested = (previewCurrent?.deducted ?? []).reduce((sum, d) => sum + d.days, 0);
  const check =
    countsBalance && previewCurrent?.balance
      ? {
          requested: formatDays(requested, lang),
          available: formatDays(previewCurrent.balance.before, lang),
          exceeds: previewCurrent.warnings.includes("exceeds_balance"),
        }
      : null;
  // B14 decision 8: below the type minimum per request HR is warned (never blocked).
  const minimum = checkAgainstMinimum(
    requested || (previewCurrent?.calendarDays ?? 0),
    selectedType?.minRequestDays ?? 0,
  );
  const pending = create.isPending || update.isPending || attachProof.isPending;

  // Coverage what-if (B18, decision 22): debounced 300 ms, only with a person and a valid range.
  useEffect(() => {
    if (!open || !employeeId || !validRange) {
      setCoverageInput(null);
      return;
    }
    const next: CoverageCheckInput = {
      employeeId,
      startOn,
      endOn,
      halfDay: effectiveHalfDay,
      typeId: typeId || null,
      excludeAbsenceId: absence?.id ?? null,
    };
    const timer = setTimeout(() => setCoverageInput(next), 300);
    return () => clearTimeout(timer);
  }, [open, employeeId, startOn, endOn, effectiveHalfDay, typeId, absence?.id, validRange]);
  const coverage = useCoverageCheck(coverageInput);
  // The last result for these same inputs decides; while loading without one, no coverage reason.
  const coverageCurrent =
    coverageInput &&
    coverageInput.employeeId === employeeId &&
    coverageInput.startOn === startOn &&
    coverageInput.endOn === endOn &&
    coverageInput.halfDay === effectiveHalfDay &&
    coverageInput.typeId === (typeId || null)
      ? coverage.data
      : undefined;

  const submit = async (confirmed = false) => {
    setError(null);
    if (!employeeId || !typeId || !startOn || !endOn) return setError(t("absences.form.required"));
    // DateInput already explains the rule inline; this only blocks the save.
    if (!validRange) return;
    if (!confirmed) {
      const reasons: ConfirmReason[] = [];
      if (check?.exceeds) reasons.push("balance");
      if (minimum.below) reasons.push("minimum");
      if (needsCoverageConfirmation(coverageCurrent, selectedType)) reasons.push("coverage");
      if (reasons.length) return setConfirmReasons(reasons);
    }
    const payload = {
      employeeId,
      typeId,
      startOn,
      endOn,
      halfDay: effectiveHalfDay,
      notes: notes.trim() || undefined,
    } as const;
    let id: string;
    try {
      if (absence) {
        await update.mutateAsync({ id: absence.id, version: absence.version, absence: payload });
        id = absence.id;
      } else {
        id = (await create.mutateAsync(payload)).id;
      }
    } catch (err) {
      setError(t(`people.errors.${peopleErrorCode(err)}`));
      return;
    }
    if (file) {
      try {
        await attachProof.mutateAsync({
          absenceId: id,
          employeeId,
          name: `${t("absences.list.proof")} ${startOn}`,
          file,
        });
      } catch {
        toast.error(t("absences.form.proofFailed"));
      }
    }
    toast.success(absence ? t("absences.form.updated") : t("absences.form.created"));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {absence ? t("absences.form.editTitle") : t("absences.form.createTitle")}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t("absences.form.healthWarning")}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="absence-employee" required>
              {t("absences.form.employee")}
            </Label>
            <NativeSelect
              id="absence-employee"
              value={employeeId}
              disabled={Boolean(absence) || Boolean(fixedEmployeeId)}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">{t("absences.form.employeePlaceholder")}</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="absence-type" required>
              {t("absences.form.type")}
            </Label>
            <NativeSelect
              id="absence-type"
              value={typeId}
              onChange={(e) => setTypeId(e.target.value)}
            >
              <option value="">{t("absences.form.typePlaceholder")}</option>
              {selectable.map((ty) => (
                <option key={ty.id} value={ty.id}>
                  {absenceTypeLabel(t, ty)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="absence-start" required>
                {t("absences.form.start")}
              </Label>
              <DateInput
                id="absence-start"
                value={startOn}
                onChange={(v) => {
                  setStartOn(v);
                  if (endOn < v) setEndOn(v);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="absence-end" required>
                {t("absences.form.end")}
              </Label>
              <DateInput
                id="absence-end"
                min={endWindow.min}
                max={endWindow.max}
                value={endOn}
                onChange={setEndOn}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="absence-half">{t("absences.form.halfDay")}</Label>
            <NativeSelect
              id="absence-half"
              value={singleDay && halfDay === "both" ? "none" : halfDay}
              onChange={(e) => setHalfDay(e.target.value as HalfDay)}
            >
              {halfDayOptions.map((h) => (
                <option key={h} value={h}>
                  {t(`absences.halfDay.${h}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
          {employeeId && validRange && (
            <div
              aria-live="polite"
              className={
                check?.exceeds
                  ? "space-y-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                  : "space-y-1 rounded-md border bg-muted/40 p-3 text-sm"
              }
            >
              {minimum.below && (
                <p className="font-medium text-amber-700 dark:text-amber-400">
                  {t("absenceRequestsHr.minimum.below", {
                    days: formatDays(minimum.days, lang),
                    min: formatDays(minimum.min, lang),
                  })}
                </p>
              )}
              {preview.isError ? (
                <p className="text-destructive">
                  {t("absences.preview.error", {
                    error: t(`people.errors.${peopleErrorCode(preview.error)}`),
                  })}
                </p>
              ) : !preview.data ? (
                <p className="text-muted-foreground">{t("absences.preview.loading")}</p>
              ) : (
                <div className={preview.isFetching ? "opacity-60" : undefined}>
                  <p>
                    {t("absences.preview.days", {
                      calendar: formatDays(preview.data.calendarDays, lang),
                      business: formatDays(preview.data.businessDays, lang),
                    })}
                  </p>
                  {(preview.data.deducted ?? []).map((d) => (
                    <p key={`${d.year}-${d.unit}`} className="font-medium">
                      {t("absences.preview.deducts", {
                        days: formatDays(d.days, lang),
                        unit: t(`absences.ledger.unitDays.${d.unit}`),
                        year: d.year,
                      })}
                    </p>
                  ))}
                  {preview.data.balance && (
                    <p>
                      {t("absences.preview.balance", {
                        year: preview.data.balance.year,
                        before: formatDays(preview.data.balance.before, lang),
                        after: formatDays(preview.data.balance.after, lang),
                        unit: t(`absences.ledger.unitDays.${preview.data.balance.unit}`),
                      })}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-semibold uppercase text-muted-foreground">
                    {t("absences.preview.holidays")}
                  </p>
                  {preview.data.holidays.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {t("absences.preview.noHolidays")}
                    </p>
                  ) : (
                    <ul className="text-xs">
                      {preview.data.holidays.map((h) => (
                        <li key={h.date}>
                          {formatDay(h.date, lang)} · {h.name}
                        </li>
                      ))}
                    </ul>
                  )}
                  {preview.data.warnings.length > 0 && (
                    <ul className="mt-1 space-y-0.5">
                      {preview.data.warnings.map((w) => (
                        <li key={w} className="flex items-start gap-1.5 text-xs font-medium">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                          {t(`absences.warnings.${w}`)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
          {coverageInput && (
            <CoverageImpact
              impact={coverage.data}
              isLoading={coverage.isLoading}
              isError={coverage.isError}
            />
          )}
          <div className="space-y-1.5">
            <Label htmlFor="absence-notes">{t("absences.form.notes")}</Label>
            <Textarea
              id="absence-notes"
              maxLength={500}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              aria-describedby="absence-notes-warning"
            />
            <p
              id="absence-notes-warning"
              className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {t("absences.form.healthWarning")}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="absence-proof">{t("absences.form.proof")}</Label>
            <Input
              id="absence-proof"
              type="file"
              accept={PROOF_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <p className="text-xs text-muted-foreground">
              {selectedType?.requiresProof ? `${t("absences.form.proofExpected")} ` : ""}
              {t("absences.form.proofNote")}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t("absences.form.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t("absences.form.saving") : t("absences.form.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <AlertDialog
        open={confirmReasons.length > 0}
        onOpenChange={(o) => !o && setConfirmReasons([])}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmReasons.includes("coverage")
                ? t("coverageCheck.confirmTitle")
                : t("absences.form.exceedsTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {confirmReasons.includes("balance") && (
                  <p>
                    {t("absences.form.exceedsBody", {
                      requested: check?.requested ?? 0,
                      available: check?.available ?? 0,
                    })}
                  </p>
                )}
                {confirmReasons.includes("coverage") && <p>{t("coverageCheck.confirmCoverage")}</p>}
                {confirmReasons.includes("minimum") && (
                  <p>
                    {t("absenceRequestsHr.minimum.below", {
                      days: formatDays(minimum.days, lang),
                      min: formatDays(minimum.min, lang),
                    })}
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {confirmReasons.includes("coverage")
                ? t("coverageCheck.confirmBack")
                : t("absences.form.exceedsBack")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmReasons([]);
                void submit(true);
              }}
            >
              {confirmReasons.includes("coverage")
                ? t("coverageCheck.confirmProceed")
                : t("absences.form.exceedsConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
