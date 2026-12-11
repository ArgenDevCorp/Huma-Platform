/**
 * Bulk assignment of an agreement (decision 13): filter by department or location, pick up to
 * 500 people, effective date and optional category (decision 26: never union membership).
 */
import { useEffect, useMemo, useState } from "react";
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
import { dateBoundsError } from "@/lib/date-bounds";
import { useT } from "@/lib/i18n";
import { ASSIGNMENT_MIN_DATE } from "@/lib/labor-agreements/types";
import { addDays } from "@/lib/org-today";
import { useAgreementMutations } from "@/lib/labor-agreements/hooks";
import type { AgreementsOverview } from "@/lib/labor-agreements/types";
import { peopleErrorCode } from "@/lib/people/types";

const MAX = 500;
const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm disabled:opacity-60";

export function AssignDialog({
  open,
  overview,
  initialAgreementId,
  onClose,
}: {
  open: boolean;
  overview: AgreementsOverview;
  initialAgreementId: string | null;
  onClose: () => void;
}) {
  const { t } = useT();
  const { assign } = useAgreementMutations();
  const [department, setDepartment] = useState("");
  const [location, setLocation] = useState("");
  const [agreementId, setAgreementId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(overview.today);
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setDepartment("");
    setLocation("");
    setAgreementId(initialAgreementId ?? "");
    setEffectiveFrom(overview.today);
    setCategory("");
    setSelected(new Set());
  }, [open, initialAgreementId, overview.today]);

  const people = useMemo(
    () =>
      overview.people.filter(
        (p) =>
          (!department || p.departmentId === department) &&
          (!location || p.locationId === location),
      ),
    [overview.people, department, location],
  );
  const active = overview.agreements.filter((a) => !a.archivedAt);
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (on && next.size < MAX) next.add(id);
      else next.delete(id);
      return next;
    });

  const submit = () => {
    const dateOk =
      dateBoundsError(effectiveFrom, {
        min: ASSIGNMENT_MIN_DATE,
        max: addDays(overview.today, 366),
      }) === null;
    if (selected.size === 0 || !dateOk) {
      toast.error(t("laborAgreements.assign.required"));
      return;
    }
    assign.mutate(
      {
        employeeIds: [...selected],
        agreementId: agreementId || null,
        effectiveFrom,
        category: category.trim() || null,
      },
      {
        onSuccess: ({ count }) => {
          toast.success(t("laborAgreements.assign.saved", { count }));
          onClose();
        },
        onError: (err) => toast.error(t(`people.errors.${peopleErrorCode(err)}`)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("laborAgreements.assign.title")}</DialogTitle>
          <DialogDescription>{t("laborAgreements.assign.max")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="assign-agreement">{t("laborAgreements.assign.agreement")}</Label>
            <select
              id="assign-agreement"
              className={selectClass}
              value={agreementId}
              onChange={(e) => setAgreementId(e.target.value)}
            >
              <option value="">{t("laborAgreements.assign.backToDefault")}</option>
              {active.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-from" required>
              {t("laborAgreements.assign.effectiveFrom")}
            </Label>
            <DateInput
              id="assign-from"
              min={ASSIGNMENT_MIN_DATE}
              max={addDays(overview.today, 366)}
              value={effectiveFrom}
              onChange={setEffectiveFrom}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="assign-category">{t("laborAgreements.assign.category")}</Label>
            <Input
              id="assign-category"
              maxLength={60}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t("laborAgreements.assign.categoryHelp")}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-dept">{t("laborAgreements.assign.filterDepartment")}</Label>
            <select
              id="assign-dept"
              className={selectClass}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="">{t("laborAgreements.assign.all")}</option>
              {overview.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-loc">{t("laborAgreements.assign.filterLocation")}</Label>
            <select
              id="assign-loc"
              className={selectClass}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            >
              <option value="">{t("laborAgreements.assign.all")}</option>
              {overview.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={people.length > 0 && people.every((p) => selected.has(p.id))}
              onChange={(e) =>
                setSelected(
                  e.target.checked ? new Set(people.slice(0, MAX).map((p) => p.id)) : new Set(),
                )
              }
            />
            {t("laborAgreements.assign.selectAll")}
          </label>
          <span className="text-muted-foreground">
            {t("laborAgreements.assign.selected", { count: selected.size })}
          </span>
        </div>
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
          {people.map((p) => (
            <li key={p.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.has(p.id)}
                  onChange={(e) => toggle(p.id, e.target.checked)}
                />
                <span className="truncate">{p.name}</span>
              </label>
            </li>
          ))}
        </ul>
        {selected.size > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            {t("laborAgreements.assign.impact", { count: selected.size })}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("laborAgreements.editor.cancel")}
          </Button>
          <Button type="button" disabled={assign.isPending} onClick={submit}>
            {t("laborAgreements.assign.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
