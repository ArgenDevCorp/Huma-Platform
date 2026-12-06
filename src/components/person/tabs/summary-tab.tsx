/** Summary tab (B22 decision 11): job data, status, probation and exit data (if allowed). */
import { RecordProbation } from "@/components/leader-alerts/record-probation";
import { EmployeeRegimeCard } from "@/components/labor-agreements/employee-regime-card";
import { DetailField } from "@/components/person/record-fields";
import { PortalAccessCard } from "@/components/portal/portal-access-card";
import { useT } from "@/lib/i18n";
import { formatDate, valueLabel } from "@/lib/people/display";
import { useOrgToday } from "@/lib/people/hooks";
import {
  CONTRACT_TYPE_LABEL,
  EXIT_TYPE_LABEL,
  MODALITY_LABEL,
  WORK_SCHEDULE_LABEL,
  formatFileNumber,
} from "@/lib/people/mapping";
import { deriveLifecycle } from "@/lib/people/model";
import { LIFECYCLE_LABEL } from "@/lib/people/mapping";
import type { EmployeeOverview } from "@/lib/people/types";

export function SummaryTab({ overview }: { overview: EmployeeOverview }) {
  const { t } = useT();
  const today = useOrgToday();
  const locale = t("payroll.locale");
  const e = overview.employee;
  const lifecycle = LIFECYCLE_LABEL[deriveLifecycle(e, today)];
  const dash = "—";
  const hasExitDetails = e.exitType !== null || e.exitReason !== null;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DetailField
          label={t("personPage.summary.fileNumber")}
          value={formatFileNumber(e.fileNumber)}
        />
        <DetailField label={t("personPage.summary.position")} value={e.position || dash} />
        <DetailField label={t("personPage.summary.department")} value={e.departmentName || dash} />
        <DetailField
          label={t("personPage.summary.location")}
          value={[e.country, e.city].filter(Boolean).join(", ") || dash}
        />
        <DetailField label={t("personPage.summary.lead")} value={e.managerName || dash} />
        <DetailField
          label={t("personPage.summary.modality")}
          value={valueLabel(MODALITY_LABEL[e.modality], t)}
        />
        <DetailField
          label={t("personPage.summary.contractType")}
          value={e.contractType ? CONTRACT_TYPE_LABEL[e.contractType] : dash}
        />
        <DetailField
          label={t("personPage.summary.workSchedule")}
          value={e.workSchedule ? WORK_SCHEDULE_LABEL[e.workSchedule] : dash}
        />
        <DetailField
          label={t("personPage.summary.hireDate")}
          value={formatDate(e.hireDate, locale)}
        />
        <DetailField
          label={t("personPage.summary.birthday")}
          value={formatDate(e.birthDate, locale)}
        />
        <DetailField label={t("personPage.summary.workEmail")} value={e.workEmail || dash} />
        <DetailField
          label={t("personPage.summary.stage")}
          value={t(`personPage.stages.${e.stage}`)}
        />
        <DetailField label={t("personPage.summary.status")} value={valueLabel(lifecycle, t)} />
        {e.exitDate && (
          <>
            <DetailField
              label={t("personPage.summary.exitDate")}
              value={formatDate(e.exitDate, locale)}
            />
            <DetailField
              label={t("personPage.summary.personalEmail")}
              value={e.personalEmail || dash}
            />
          </>
        )}
        {e.exitDate && hasExitDetails && (
          <>
            <DetailField
              label={t("personPage.summary.exitType")}
              value={e.exitType ? valueLabel(EXIT_TYPE_LABEL[e.exitType], t) : dash}
            />
            <DetailField
              label={t("personPage.summary.reason")}
              value={e.exitReason ? valueLabel(e.exitReason, t) : dash}
            />
            <DetailField
              label={t("personPage.summary.rehireable")}
              value={
                e.rehireEligible === null
                  ? dash
                  : e.rehireEligible
                    ? t("peopleList.yes")
                    : t("peopleList.no")
              }
            />
          </>
        )}
      </div>
      <RecordProbation employeeId={e.id} />
      <EmployeeRegimeCard employeeId={e.id} />
      <PortalAccessCard employeeId={e.id} exited={e.stage === "exited"} />
    </div>
  );
}
