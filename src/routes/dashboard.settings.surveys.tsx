import { createFileRoute } from "@tanstack/react-router";
import { SurveyLifecycleSection } from "@/components/settings/survey-lifecycle-section";
import { SurveyPrivacySection } from "@/components/settings/survey-privacy-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/surveys")({
  head: () => settingsGroupHead("surveys"),
  component: SurveysSettings,
});

/**
 * OPS-11: the automatic onboarding and exit surveys (surveys view; editing needs surveys edit).
 * Reached from "Configurar" in Encuestas and from the onboarding check-ins.
 */
function SurveysSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="surveys">
      {(s) => (
        <SettingsPage
          group="surveys"
          readOnlyNotice={s.surveysLifecycle.edit ? undefined : t("settings.readOnly.surveys")}
        >
          <SettingsSection
            id="lifecycle"
            title={t("surveyReport.screen.lifecycle.title")}
            description={t("surveyReport.screen.lifecycle.hint")}
          >
            <SurveyLifecycleSection canEdit={s.surveysLifecycle.edit} />
          </SettingsSection>
          <SettingsSection id="privacy" title={t("surveyReport.screen.privacy.title")}>
            <SurveyPrivacySection />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
