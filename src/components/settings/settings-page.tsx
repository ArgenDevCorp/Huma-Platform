/** Building blocks of the settings hub pages: page frame, sections and anchors. */
import { Link, Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";
import {
  settingsGroupPath,
  type Gate,
  type SettingsGroupId,
  type SettingsSectionId,
} from "@/lib/settings/groups";
import { useSettingsGroups } from "@/lib/settings/hooks";
import { useScrollToHash } from "@/lib/settings/use-scroll-to-hash";

export type SettingsAnchor = { id: string; label: string };

/** Clears the sticky dashboard header (h-20) when a section is scrolled to. */
const SETTINGS_SCROLL_MARGIN = "scroll-mt-24";

/** A group page: title, description, "En esta página" anchors and its sections. */
export function SettingsPage({
  group,
  anchors = [],
  children,
}: {
  group: SettingsGroupId;
  anchors?: SettingsAnchor[];
  children: ReactNode;
}) {
  const { t } = useT();
  useScrollToHash();
  return (
    <div className="min-w-0 space-y-8">
      <div className="space-y-3">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight">
            {t(`settings.groups.${group}.title`)}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            {t(`settings.groups.${group}.description`)}
          </p>
        </div>
        {anchors.length > 1 && (
          <nav aria-label={t("settings.onThisPage")} className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("settings.onThisPage")}
            </span>
            {anchors.map((a) => (
              <Link
                key={a.id}
                to={settingsGroupPath(group)}
                hash={a.id}
                hashScrollIntoView={{ block: "start" }}
                className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-muted"
              >
                {a.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * One block of a group page. Groups with a single section skip the heading (`title` omitted):
 * the group title already names it.
 */
export function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title?: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={title ? `${id}-title` : undefined}
      className={`${SETTINGS_SCROLL_MARGIN} space-y-4`}
    >
      {title && (
        <div>
          <h3 id={`${id}-title`} className="text-xl font-bold tracking-tight">
            {title}
          </h3>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Renders a group page only for people who see the group; anyone else (a shared link, a lost
 * permission) goes back to `/dashboard/settings`, which picks a group they do see.
 */
export function SettingsGroupGate({
  group,
  children,
}: {
  group: Exclude<SettingsGroupId, "recruiting">;
  children: (sections: Record<SettingsSectionId, Gate>) => ReactNode;
}) {
  const { byId } = useSettingsGroups({ withRecruiting: false });
  const g = byId[group];
  if (!g.see) return <Navigate to="/dashboard/settings" replace />;
  return <>{children(g.sections)}</>;
}
