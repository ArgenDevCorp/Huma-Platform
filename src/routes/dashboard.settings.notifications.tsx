import { createFileRoute } from "@tanstack/react-router";
import { EmailAutomationsSection } from "@/components/settings/email-automations";
import { LeaderAlertsSection } from "@/components/settings/leader-alerts-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/notifications")({
  head: () => settingsGroupHead("notifications"),
  component: NotificationsSettings,
});

/**
 * Scheduled mails by date: the automations (owner/admin; onboarding viewers see only their
 * preboarding notice opt-in) and the leader alerts (owner/admin).
 */
function NotificationsSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="notifications">
      {(s) => (
        <SettingsPage
          group="notifications"
          // Onboarding viewers only get their own preboarding notice opt-in.
          description={
            s.leaderAlerts.see ? undefined : t("settings.groups.notifications.descriptionPersonal")
          }
          anchors={[
            ...(s.automations.see
              ? [{ id: "automations", label: t("settings.sections.automations") }]
              : []),
            ...(s.leaderAlerts.see
              ? [{ id: "leader-alerts", label: t("leaderAlerts.title") }]
              : []),
          ]}
        >
          {s.automations.see && (
            <SettingsSection
              id="automations"
              // Alone on the page (the opt-in only), the group title and description name it.
              title={s.leaderAlerts.see ? t("settings.sections.automations") : undefined}
              description={t("settings.sections.automationsDescription")}
            >
              <EmailAutomationsSection />
            </SettingsSection>
          )}
          {s.leaderAlerts.see && (
            <SettingsSection
              id="leader-alerts"
              title={t("leaderAlerts.title")}
              description={t("leaderAlerts.description")}
            >
              <LeaderAlertsSection />
            </SettingsSection>
          )}
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
