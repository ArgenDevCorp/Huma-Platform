import { Link } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import {
  settingsGroupPath,
  type SettingsGroupId,
  type SettingsSectionId,
} from "@/lib/settings/groups";
import { useSettingsGroups } from "@/lib/settings/hooks";

/**
 * "Configurar" in a module header: opens the module's settings group, and only for people who
 * can edit it (viewers still reach the read-only settings from Ajustes). Same rule as the hub,
 * via `useSettingsGroups`; deliberately not `canFollowLink`, which would check `access.settings`.
 * One size everywhere, and the first of the header actions so it sits in the same place.
 */
export function ModuleSettingsButton({
  group,
  hash,
  section,
}: {
  group: SettingsGroupId;
  /** Section of the group page to land on. */
  hash?: string;
  /** Show the button only to people who edit this section (not just any of the group). */
  section?: SettingsSectionId;
}) {
  const { t } = useT();
  // Only the Selección button needs the Selección settings (pilot on); the rest skip the fetch.
  const { byId } = useSettingsGroups({ withRecruiting: group === "recruiting" });
  if (section ? !byId[group].sections[section].edit : !byId[group].edit) return null;
  return (
    <Button asChild variant="outline">
      <Link
        to={settingsGroupPath(group)}
        hash={hash}
        aria-label={t("settings.configureModule", {
          module: t(`settings.groups.${group}.title`),
        })}
      >
        <Settings2 className="h-4 w-4" aria-hidden="true" />
        {t("settings.configure")}
      </Link>
    </Button>
  );
}
