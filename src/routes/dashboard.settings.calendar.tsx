import { createFileRoute } from "@tanstack/react-router";
import { HolidaysSection } from "@/components/settings/holidays-section";
import { LaborAgreementsSection } from "@/components/settings/labor-agreements-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/dashboard/settings/calendar")({
  head: () => settingsGroupHead("calendar"),
  component: CalendarSettings,
});

/** B17: holidays (with the regions) and labor agreements, both feed balances and day counts. */
function CalendarSettings() {
  const { t } = useT();
  return (
    <SettingsGroupGate group="calendar">
      {(s) => (
        <SettingsPage
          group="calendar"
          anchors={[
            ...(s.holidays.see ? [{ id: "holidays", label: t("holidays.sectionTitle") }] : []),
            ...(s.agreements.see
              ? [{ id: "agreements", label: t("laborAgreements.sectionTitle") }]
              : []),
          ]}
        >
          {s.holidays.see && (
            <SettingsSection
              id="holidays"
              title={t("holidays.sectionTitle")}
              description={t("holidays.sectionDescription")}
              readOnlyNotice={s.holidays.edit ? undefined : t("settings.readOnly.holidays")}
            >
              <HolidaysSection canEdit={s.holidays.edit} />
            </SettingsSection>
          )}
          {s.agreements.see && (
            <SettingsSection
              id="agreements"
              title={t("laborAgreements.sectionTitle")}
              description={t("laborAgreements.sectionDescription")}
              readOnlyNotice={s.agreements.edit ? undefined : t("laborAgreements.readOnly")}
            >
              <LaborAgreementsSection />
            </SettingsSection>
          )}
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
