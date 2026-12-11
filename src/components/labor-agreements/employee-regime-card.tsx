/**
 * Person → Summary: vacation regime (B17 T9). Agreement and its origin, category, unit, region,
 * seniority and own assignment history; change or delete with absences/records/payroll edit.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCountryName } from "@/components/settings/location-region-select";
import { dateBoundsError } from "@/lib/date-bounds";
import { useT } from "@/lib/i18n";
import { ASSIGNMENT_MIN_DATE } from "@/lib/labor-agreements/types";
import { addDays } from "@/lib/org-today";
import {
  useAgreementAccess,
  useAgreementMutations,
  useEmployeeRegime,
  useLaborAgreements,
} from "@/lib/labor-agreements/hooks";
import { peopleErrorCode } from "@/lib/people/types";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm disabled:opacity-60";

export function EmployeeRegimeCard({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const access = useAgreementAccess();
  const countryName = useCountryName();
  const regime = useEmployeeRegime(employeeId, access.canView);
  const list = useLaborAgreements(access.canAssign);
  const { assign, deleteAssignment } = useAgreementMutations();
  const [agreementId, setAgreementId] = useState("");
  const [from, setFrom] = useState("");
  const [category, setCategory] = useState("");
  if (!access.canView || !regime.data) return null;
  const r = regime.data;
  const onError = (err: unknown) => toast.error(t(`people.errors.${peopleErrorCode(err)}`));
  const regimeDateOk =
    dateBoundsError(from || r.today, { min: ASSIGNMENT_MIN_DATE, max: addDays(r.today, 366) }) ===
    null;
  const country = countryName(r.region.countryCode);
  const region = r.region.subdivisionName ? `${r.region.subdivisionName}, ${country}` : country;

  return (
    <Card className="space-y-3 p-4">
      <h3 className="font-semibold">{t("laborAgreements.regime.title")}</h3>
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">{t("laborAgreements.regime.agreement")}</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            {r.agreement?.name ?? t("laborAgreements.regime.origins.fallback")}
            {r.agreement?.needsReview && (
              <Badge variant="secondary">{t("laborAgreements.needsReview")}</Badge>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("laborAgreements.regime.origin")}</dt>
          <dd>{t(`laborAgreements.regime.origins.${r.origin}`, { name: r.originName ?? "" })}</dd>
        </div>
        {r.category && (
          <div>
            <dt className="text-xs text-muted-foreground">
              {t("laborAgreements.regime.category")}
            </dt>
            <dd>{r.category}</dd>
          </div>
        )}
        {r.unit && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("laborAgreements.regime.unit")}</dt>
            <dd>{t(`laborAgreements.editor.units.${r.unit}`)}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-muted-foreground">{t("laborAgreements.regime.region")}</dt>
          <dd>{region}</dd>
        </div>
      </dl>
      <p className="text-sm">
        {t("laborAgreements.regime.seniority", { count: r.seniorityYears })}
      </p>
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("laborAgreements.regime.history")}</p>
        {r.history.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("laborAgreements.regime.noHistory")}</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {r.history.map((h) => (
              <li key={h.id} className="flex items-center gap-2">
                <span className="tabular-nums text-muted-foreground">{h.effectiveFrom}</span>
                <span className="truncate">
                  {h.agreementName ?? t("laborAgreements.regime.backToDefault")}
                  {h.category ? ` · ${h.category}` : ""}
                </span>
                {access.canAssign && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="ml-auto"
                    aria-label={t("laborAgreements.regime.deleteAssignment")}
                    disabled={deleteAssignment.isPending}
                    onClick={() =>
                      deleteAssignment.mutate(h.id, {
                        onSuccess: () => toast.success(t("laborAgreements.regime.deleted")),
                        onError,
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {access.canAssign && list.data && (
        <form
          className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_10rem_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (!regimeDateOk) return;
            assign.mutate(
              {
                employeeIds: [employeeId],
                agreementId: agreementId || null,
                effectiveFrom: from || r.today,
                category: category.trim() || null,
              },
              {
                onSuccess: () => {
                  toast.success(t("laborAgreements.regime.changed"));
                  setCategory("");
                },
                onError,
              },
            );
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`regime-agr-${employeeId}`}>
              {t("laborAgreements.assign.agreement")}
            </Label>
            <select
              id={`regime-agr-${employeeId}`}
              className={selectClass}
              value={agreementId}
              onChange={(e) => setAgreementId(e.target.value)}
            >
              <option value="">{t("laborAgreements.regime.backToDefault")}</option>
              {list.data.agreements
                .filter((a) => !a.archivedAt)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`regime-from-${employeeId}`}>
              {t("laborAgreements.regime.change")}
            </Label>
            <DateInput
              id={`regime-from-${employeeId}`}
              min={ASSIGNMENT_MIN_DATE}
              max={addDays(r.today, 366)}
              value={from || r.today}
              onChange={setFrom}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`regime-cat-${employeeId}`}>
              {t("laborAgreements.assign.category")}
            </Label>
            <Input
              id={`regime-cat-${employeeId}`}
              maxLength={60}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={assign.isPending || !regimeDateOk}>
            {t("laborAgreements.regime.changeSave")}
          </Button>
          <p className="text-xs text-muted-foreground sm:col-span-4">
            {t("laborAgreements.assign.categoryHelp")}
          </p>
        </form>
      )}
    </Card>
  );
}
