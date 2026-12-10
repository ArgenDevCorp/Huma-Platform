import { createFileRoute, Link } from "@tanstack/react-router";
import { AccountSection } from "@/components/settings/account-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/preferences")({
  head: () => settingsGroupHead("preferences"),
  component: PreferencesSettings,
});

/** Personal preferences saved in this browser; account security lives in "Mi cuenta". */
function PreferencesSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="preferences">
      {() => (
        <SettingsPage group="preferences">
          <p className="text-sm">
            {t("settings.preferences.securityHint")}{" "}
            <Link to="/dashboard/account" className="font-medium text-primary underline">
              {t("settings.preferences.securityLink")}
            </Link>
            .
          </p>
          <SettingsSection id="account">
            <AccountSection />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
