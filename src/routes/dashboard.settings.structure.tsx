import { createFileRoute } from "@tanstack/react-router";
import { StructureSection } from "@/components/settings/structure-section";
import {
  SettingsGroupGate,
  SettingsPage,
  SettingsSection,
} from "@/components/settings/settings-page";
import { settingsGroupHead } from "@/lib/settings/head";
import { useHolidayAccess } from "@/lib/holidays/hooks";

export const Route = createFileRoute("/dashboard/settings/structure")({
  head: () => settingsGroupHead("structure"),
  component: StructureSettings,
});

/** Areas and locations: payroll edit; a location's province also with absences edit (B17). */
function StructureSettings() {
  const { canEditRegion } = useHolidayAccess();
  return (
    <SettingsGroupGate group="structure">
      {(s) => (
        <SettingsPage group="structure">
          <SettingsSection id="structure">
            <StructureSection canEdit={s.structure.edit} canEditRegion={canEditRegion} />
          </SettingsSection>
        </SettingsPage>
      )}
    </SettingsGroupGate>
  );
}
