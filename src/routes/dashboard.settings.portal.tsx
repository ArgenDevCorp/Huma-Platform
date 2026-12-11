import { createFileRoute } from "@tanstack/react-router";
import { PortalDirectorySection } from "@/components/settings/portal-directory-section";
import { PortalLinksSection } from "@/components/settings/portal-links-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { useT } from "@/lib/i18n";
import { settingsGroupHead } from "@/lib/settings/head";

export const Route = createFileRoute("/dashboard/settings/portal")({
  head: () => settingsGroupHead("portal"),
  component: PortalSettings,
});

/** Employee portal: directory fields, the calendar's absences and company links (owner/admin). */
function PortalSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="portal">
      {(s) => (
        <SettingsPage group="portal">
          <SettingsSection id="directory">
            <PortalDirectorySection canEdit={s.portalDirectory.edit} />
          </SettingsSection>
          <SettingsSection
            id="links"
            title={t("portalUx.links.adminTitle")}
            description={t("portalUx.links.adminHint")}
          >
            <PortalLinksSection canEdit={s.portalDirectory.edit} />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
