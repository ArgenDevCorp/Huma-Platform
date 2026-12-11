import { createFileRoute } from "@tanstack/react-router";
import { BuddyKitSection } from "@/components/settings/buddy-kit-section";
import { ChecklistTemplateSection } from "@/components/settings/checklist-template-section";
import { OnboardingPulsesSection } from "@/components/settings/onboarding-pulses-section";
import { OnboardingTaskMailSetting } from "@/components/settings/email-automations";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
  type SettingsAnchor,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/onboarding")({
  head: () => settingsGroupHead("onboarding"),
  component: OnboardingSettings,
});

/**
 * B20: buddy kit and onboarding pulses (onboarding view; editing needs onboarding edit).
 * PL-07: the onboarding checklist template (onboarding) and the offboarding one (offboarding
 * view / edit), so offboarding-only users see just that section.
 */
function OnboardingSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="onboarding">
      {(s) => {
        const anyEdit =
          s.onboardingChecklist.edit ||
          s.onboardingTaskMail.edit ||
          s.buddyKit.edit ||
          s.pulses.edit ||
          s.offboardingChecklist.edit;
        const anchors: SettingsAnchor[] = [
          s.onboardingChecklist.see && {
            id: "onboarding-checklist",
            label: t("settings.checklistTemplate.onboardingTitle"),
          },
          s.onboardingTaskMail.see && {
            id: "task-mail",
            label: t("settings.onboardingTaskMail.title"),
          },
          s.buddyKit.see && { id: "buddy-kit", label: t("onboarding.buddyKit.sectionTitle") },
          s.pulses.see && { id: "pulses", label: t("onboardingPulses.settings.title") },
          s.offboardingChecklist.see && {
            id: "offboarding-checklist",
            label: t("settings.checklistTemplate.offboardingTitle"),
          },
        ].filter((a): a is SettingsAnchor => Boolean(a));
        // A section is read-only while another one on the page is editable: say it there.
        const sectionNotice = (see: boolean, edit: boolean, key: string) =>
          see && !edit && anyEdit ? t(key) : undefined;
        return (
          <SettingsPage
            group="onboarding"
            description={
              s.onboardingChecklist.see
                ? undefined
                : t("settings.groups.onboarding.offboardingOnly")
            }
            readOnlyNotice={
              anyEdit
                ? undefined
                : s.onboardingChecklist.see
                  ? t("settings.readOnly.onboarding")
                  : t("settings.readOnly.offboarding")
            }
            anchors={anchors}
          >
            {s.onboardingChecklist.see && (
              <SettingsSection
                id="onboarding-checklist"
                title={t("settings.checklistTemplate.onboardingTitle")}
                description={t("settings.checklistTemplate.onboardingDescription")}
                readOnlyNotice={sectionNotice(
                  true,
                  s.onboardingChecklist.edit,
                  "settings.readOnly.onboarding",
                )}
              >
                <ChecklistTemplateSection kind="onboarding" canEdit={s.onboardingChecklist.edit} />
              </SettingsSection>
            )}
            {s.onboardingTaskMail.see && (
              <SettingsSection
                id="task-mail"
                title={t("settings.onboardingTaskMail.title")}
                description={t("settings.onboardingTaskMail.description")}
              >
                <OnboardingTaskMailSetting />
              </SettingsSection>
            )}
            {s.buddyKit.see && (
              <SettingsSection
                id="buddy-kit"
                title={t("onboarding.buddyKit.sectionTitle")}
                description={t("onboarding.buddyKit.sectionDescription")}
                readOnlyNotice={sectionNotice(
                  true,
                  s.buddyKit.edit,
                  "settings.readOnly.onboarding",
                )}
              >
                <BuddyKitSection canEdit={s.buddyKit.edit} />
              </SettingsSection>
            )}
            {s.pulses.see && (
              <SettingsSection
                id="pulses"
                title={t("onboardingPulses.settings.title")}
                description={t("onboardingPulses.settings.description")}
                readOnlyNotice={sectionNotice(true, s.pulses.edit, "settings.readOnly.onboarding")}
              >
                <OnboardingPulsesSection />
              </SettingsSection>
            )}
            {s.offboardingChecklist.see && (
              <SettingsSection
                id="offboarding-checklist"
                title={t("settings.checklistTemplate.offboardingTitle")}
                description={t("settings.checklistTemplate.offboardingDescription")}
                readOnlyNotice={sectionNotice(
                  true,
                  s.offboardingChecklist.edit,
                  "settings.readOnly.offboarding",
                )}
              >
                <ChecklistTemplateSection
                  kind="offboarding"
                  canEdit={s.offboardingChecklist.edit}
                />
              </SettingsSection>
            )}
          </SettingsPage>
        );
      }}
    </SettingsGroupGate>
  );
}
