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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import { useAbsenceMutations } from "@/lib/absences/hooks";
import { HALF_DAYS, type Absence, type AbsenceType, type HalfDay } from "@/lib/absences/types";
import { peopleErrorCode } from "@/lib/people/types";
import { ALLOWED_FILE_TYPES } from "@/lib/files/limits";
import { absenceTypeLabel, NativeSelect } from "./shared";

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
  const { t } = useT();
  const { create, update, attachProof } = useAbsenceMutations();
  const [employeeId, setEmployeeId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [startOn, setStartOn] = useState(defaultDate);
  const [endOn, setEndOn] = useState(defaultDate);
  const [halfDay, setHalfDay] = useState<HalfDay>("none");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  }, [open, absence, fixedEmployeeId, defaultDate]);

  const selectable = types.filter((ty) => !ty.archived || ty.id === absence?.typeId);
  const selectedType = types.find((ty) => ty.id === typeId);
  const singleDay = startOn === endOn;
  const halfDayOptions = HALF_DAYS.filter((h) => !(singleDay && h === "both"));
  const pending = create.isPending || update.isPending || attachProof.isPending;

  const submit = async () => {
    setError(null);
    if (!employeeId || !typeId || !startOn || !endOn) return setError(t("absences.form.required"));
    if (endOn < startOn) return setError(t("absences.form.invalidRange"));
    const payload = {
      employeeId,
      typeId,
      startOn,
      endOn,
      halfDay: singleDay && halfDay === "both" ? "none" : halfDay,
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
            <Label htmlFor="absence-employee">{t("absences.form.employee")}</Label>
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
            <Label htmlFor="absence-type">{t("absences.form.type")}</Label>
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
              <Label htmlFor="absence-start">{t("absences.form.start")}</Label>
              <Input
                id="absence-start"
                type="date"
                value={startOn}
                onChange={(e) => {
                  setStartOn(e.target.value);
                  if (endOn < e.target.value) setEndOn(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="absence-end">{t("absences.form.end")}</Label>
              <Input
                id="absence-end"
                type="date"
                min={startOn}
                value={endOn}
                onChange={(e) => setEndOn(e.target.value)}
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
    </Dialog>
  );
}
