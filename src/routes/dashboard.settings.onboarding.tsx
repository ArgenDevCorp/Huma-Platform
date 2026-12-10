import { createFileRoute } from "@tanstack/react-router";
import { BuddyKitSection } from "@/components/settings/buddy-kit-section";
import { OnboardingPulsesSection } from "@/components/settings/onboarding-pulses-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/onboarding")({
  head: () => settingsGroupHead("onboarding"),
  component: OnboardingSettings,
});

/** B20: buddy kit and onboarding pulses (onboarding view; editing needs onboarding edit). */
function OnboardingSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="onboarding">
      {(s) => (
        <SettingsPage
          group="onboarding"
          readOnlyNotice={
            s.buddyKit.edit || s.pulses.edit ? undefined : t("settings.readOnly.onboarding")
          }
          anchors={[
            { id: "buddy-kit", label: t("onboarding.buddyKit.sectionTitle") },
            { id: "pulses", label: t("onboardingPulses.settings.title") },
          ]}
        >
          <SettingsSection
            id="buddy-kit"
            title={t("onboarding.buddyKit.sectionTitle")}
            description={t("onboarding.buddyKit.sectionDescription")}
          >
            <BuddyKitSection canEdit={s.buddyKit.edit} />
          </SettingsSection>
          <SettingsSection
            id="pulses"
            title={t("onboardingPulses.settings.title")}
            description={t("onboardingPulses.settings.description")}
          >
            <OnboardingPulsesSection />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
