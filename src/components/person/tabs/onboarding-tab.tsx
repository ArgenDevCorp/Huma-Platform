/**
 * Onboarding/Offboarding tab (onboarding or offboarding view): stage, checklist progress and
 * links. One subcomponent per kind the user can view (listChecklistsFn answers 403 otherwise).
 * The hook reads the whole org's checklists (same cache as the Onboarding screen): accepted in
 * v1; a per-person read is left for B20. "Abrir" only for people in that module's list.
 */
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { DetailField } from "@/components/person/record-fields";
import { CheckinsBlock } from "@/components/onboarding-health/checkins-block";
import { useT } from "@/lib/i18n";
import { useChecklists, useModuleAccess, useOrgToday } from "@/lib/people/hooks";
import { inOffboardingList, inOnboardingList, toPayrollPerson } from "@/lib/people/model";
import type { ChecklistKind, EmployeeOverview } from "@/lib/people/types";

function ChecklistProgress({
  kind,
  employeeId,
  listed,
}: {
  kind: ChecklistKind;
  employeeId: string;
  /** In the module's list: otherwise "Abrir" would land on someone else's checklist. */
  listed: boolean;
}) {
  const { t } = useT();
  const checklist = useChecklists(kind)[employeeId];
  const hidden = new Set(checklist?.state.hiddenStepIds ?? []);
  const hiddenPhases = new Set(checklist?.state.hiddenPhaseIds ?? []);
  const steps = (checklist?.state.phases ?? [])
    .filter((p) => !hiddenPhases.has(p.id))
    .flatMap((p) => p.steps)
    .filter((s) => !hidden.has(s.id));
  const done = steps.filter((s) => s.done).length;
  const title =
    kind === "onboarding"
      ? t("personPage.onboarding.onboardingTitle")
      : t("personPage.onboarding.offboardingTitle");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
      <DetailField
        label={title}
        value={
          checklist
            ? t("personPage.onboarding.progress", { done, total: steps.length })
            : t("personPage.onboarding.none")
        }
      />
      {listed && (
        <Button asChild variant="outline" size="sm">
          {kind === "onboarding" ? (
            <Link to="/dashboard/onboarding" search={{ person: employeeId }}>
              {t("personPage.onboarding.open")}
            </Link>
          ) : (
            <Link to="/dashboard/offboarding" search={{ person: employeeId }}>
              {t("personPage.onboarding.open")}
            </Link>
          )}
        </Button>
      )}
    </div>
  );
}

export function OnboardingTab({ overview }: { overview: EmployeeOverview }) {
  const { t } = useT();
  const access = useModuleAccess();
  const today = useOrgToday();
  const id = overview.employee.id;
  // Same rules as the Onboarding and Offboarding lists (rule 1.6).
  const person = toPayrollPerson(overview.employee, today);
  return (
    <div className="space-y-4">
      <DetailField
        label={t("personPage.summary.stage")}
        value={t(`personPage.stages.${overview.employee.stage}`)}
      />
      {access.onboarding !== "none" && (
        <ChecklistProgress kind="onboarding" employeeId={id} listed={inOnboardingList(person)} />
      )}
      {/* B20: check-in statuses (view) and answers (edit, audited on demand). */}
      {access.onboarding !== "none" && (
        <CheckinsBlock employeeId={id} canEdit={access.onboarding === "edit"} />
      )}
      {access.offboarding !== "none" && (
        <ChecklistProgress kind="offboarding" employeeId={id} listed={inOffboardingList(person)} />
      )}
    </div>
  );
}
