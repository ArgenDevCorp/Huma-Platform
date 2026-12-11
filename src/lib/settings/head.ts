import { translate } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";
import type { SettingsGroupId } from "./groups";

/** Page title of a group route: "<Group> · Ajustes | HUMA". */
export function settingsGroupHead(group: SettingsGroupId) {
  return humaHead(
    `${translate(`settings.groups.${group}.title`)} · ${translate("settings.meta.title")}`,
    translate(`settings.groups.${group}.description`),
  );
}
