/** Building blocks of the settings hub pages: page frame, sections and anchors. */
import { Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ReadOnlyNotice } from "@/components/settings/read-only-notice";
import { useT } from "@/lib/i18n";
import { type Gate, type SettingsGroupId, type SettingsSectionId } from "@/lib/settings/groups";
import { useSettingsGroups } from "@/lib/settings/hooks";
import { useScrollToHash } from "@/lib/settings/use-scroll-to-hash";

export type SettingsAnchor = { id: string; label: string };

/** Clears the sticky dashboard header (h-20) when a section is scrolled to. */
const SETTINGS_SCROLL_MARGIN = "scroll-mt-24";

/** A group page: title, description, "En esta página" anchors and its sections. */
export function SettingsPage({
  group,
  description,
  readOnlyNotice,
  anchors = [],
  children,
}: {
  group: SettingsGroupId;
  /** Replaces the group description (a narrower view of the group). */
  description?: string;
  /** Set when nothing on the page can be edited: says so once, under the description. */
  readOnlyNotice?: string;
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
            {description ?? t(`settings.groups.${group}.description`)}
          </p>
        </div>
        {readOnlyNotice && <ReadOnlyNotice>{readOnlyNotice}</ReadOnlyNotice>}
        {anchors.length > 1 && (
          // Phones: one row of chips that scrolls sideways (no wrapping into a tall block) and
          // taller chips that are easy to tap; from sm up they wrap as before.
          <nav
            aria-label={t("settings.onThisPage")}
            className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
          >
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("settings.onThisPage")}
            </span>
            {anchors.map((a) => (
              // Plain in-page anchors: a router Link would mark every chip as the current page.
              <a
                key={a.id}
                href={`#${a.id}`}
                className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-muted sm:min-h-0"
              >
                {a.label}
              </a>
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
  readOnlyNotice,
  children,
}: {
  id: string;
  title?: string;
  description?: string;
  /** Set when this section is read-only but others on the page are not. */
  readOnlyNotice?: string;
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
      {readOnlyNotice && <ReadOnlyNotice>{readOnlyNotice}</ReadOnlyNotice>}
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
