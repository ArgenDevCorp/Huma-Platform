import { createFileRoute } from "@tanstack/react-router";
import { CompanySection } from "@/components/settings/company-section";
import { EmailSandboxSection } from "@/components/settings/email-sandbox-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/company")({
  head: () => settingsGroupHead("company"),
  component: CompanySettings,
});

/** Owners and admins; the mail test mode is owner only. */
function CompanySettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="company">
      {(s) => (
        <SettingsPage
          group="company"
          anchors={[
            { id: "identity", label: t("settings.companyData.identityTitle") },
            { id: "region", label: t("settings.companyData.regionTitle") },
            { id: "fiscal", label: t("settings.companyData.fiscalTitle") },
            ...(s.sandbox.see ? [{ id: "sandbox", label: t("settings.emailSandbox.title") }] : []),
          ]}
        >
          <SettingsSection id="company">
            <CompanySection />
          </SettingsSection>
          {s.sandbox.see && (
            <SettingsSection
              id="sandbox"
              title={t("settings.emailSandbox.title")}
              description={t("settings.emailSandbox.description")}
            >
              <EmailSandboxSection />
            </SettingsSection>
          )}
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
