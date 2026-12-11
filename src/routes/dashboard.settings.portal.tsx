import { createFileRoute } from "@tanstack/react-router";
import { PortalDirectorySection } from "@/components/settings/portal-directory-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";

export const Route = createFileRoute("/dashboard/settings/portal")({
  head: () => settingsGroupHead("portal"),
  component: PortalSettings,
});

/** Employee portal: directory fields and the calendar's absences (owner/admin only). */
function PortalSettings() {
  return (
    <SettingsGroupGate group="portal">
      {(s) => (
        <SettingsPage group="portal">
          <SettingsSection id="directory">
            <PortalDirectorySection canEdit={s.portalDirectory.edit} />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
