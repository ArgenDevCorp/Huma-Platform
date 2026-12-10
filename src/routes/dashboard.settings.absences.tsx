import { createFileRoute } from "@tanstack/react-router";
import { AbsenceRequestsSection } from "@/components/settings/absence-requests-section";
import { AbsenceTypesSection } from "@/components/settings/absence-types-section";
import { CoverageSection } from "@/components/settings/coverage-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/absences")({
  head: () => settingsGroupHead("absences"),
  component: AbsencesSettings,
});

/** B14/B18: absence types, approvals and delegations, coverage rules and blackouts. */
function AbsencesSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="absences">
      {(s) => (
        <SettingsPage
          group="absences"
          readOnlyNotice={
            s.absenceTypes.edit || s.absenceRequests.edit || s.coverage.edit
              ? undefined
              : t("settings.readOnly.absences")
          }
          anchors={[
            { id: "types", label: t("absences.types.title") },
            { id: "requests", label: t("absenceRequestsHr.settings.title") },
            { id: "coverage", label: t("coverageSettings.title") },
            { id: "blackouts", label: t("coverageSettings.blackouts.title") },
          ]}
        >
          <SettingsSection
            id="types"
            title={t("absences.types.title")}
            description={t("absences.types.description")}
          >
            <AbsenceTypesSection canEdit={s.absenceTypes.edit} />
          </SettingsSection>
          <SettingsSection
            id="requests"
            title={t("absenceRequestsHr.settings.title")}
            description={t("absenceRequestsHr.settings.description")}
          >
            <AbsenceRequestsSection canEdit={s.absenceRequests.edit} />
          </SettingsSection>
          <SettingsSection
            id="coverage"
            title={t("coverageSettings.title")}
            description={t("coverageSettings.description")}
          >
            <CoverageSection canEdit={s.coverage.edit} blackoutsId="blackouts" />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
