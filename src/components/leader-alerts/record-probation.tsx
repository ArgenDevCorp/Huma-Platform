/**
 * Optional end of the probation period in the employee record (B13 part C, decision 14). It
 * overrides the company months for the leader alert. Read with records/payroll view, edited
 * with records/payroll edit (the server function and the RPC check again).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import { useEmployeeProbation, useSetEmployeeProbation } from "@/lib/leader-alerts/hooks";
import { useModuleAccess } from "@/lib/people/hooks";

function ProbationForm({ employeeId, initial }: { employeeId: string; initial: string | null }) {
  const { t } = useT();
  const save = useSetEmployeeProbation(employeeId);
  const [value, setValue] = useState(initial ?? "");
  const id = `probation-end-${employeeId}`;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(value || null);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={id} className="text-xs">
          {t("leaderAlerts.record.title")}
        </Label>
        <Input
          id={id}
          type="date"
          className="w-44"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
      <Button type="submit" size="sm" disabled={save.isPending || (value || null) === initial}>
        {t("leaderAlerts.record.save")}
      </Button>
      {initial && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={save.isPending}
          onClick={() => {
            setValue("");
            save.mutate(null);
          }}
        >
          {t("leaderAlerts.record.clear")}
        </Button>
      )}
    </form>
  );
}

export function RecordProbation({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const access = useModuleAccess();
  const canView = access.records !== "none" || access.payroll !== "none";
  const canEdit = access.records === "edit" || access.payroll === "edit";
  const query = useEmployeeProbation(employeeId, canView);
  if (!canView || !query.data) return null;
  const value = query.data.probationEndOn;
  return (
    <div className="space-y-1">
      {canEdit ? (
        <ProbationForm key={value ?? ""} employeeId={employeeId} initial={value} />
      ) : (
        <p className="text-sm">
          <span className="text-xs font-bold uppercase tracking-wider">
            {t("leaderAlerts.record.title")}:
          </span>{" "}
          {value ?? t("leaderAlerts.record.none")}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("leaderAlerts.record.hint")}</p>
    </div>
  );
}
