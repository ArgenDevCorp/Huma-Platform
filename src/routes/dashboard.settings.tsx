import { useEffect, useRef } from "react";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { SETTINGS_NAV_SECTIONS, settingsGroupPath } from "@/lib/settings/groups";
import { useSettingsGroups } from "@/lib/settings/hooks";

/**
 * Settings hub: a nav with the groups the caller can see and one sub-route per group. The
 * access query is already loaded by the `/dashboard` loader. UI gating only: every server
 * function checks the role and the module access again.
 */
export const Route = createFileRoute("/dashboard/settings")({
  head: () => humaHead(translate("settings.meta.title"), translate("settings.meta.description")),
  component: SettingsLayout,
});

function SettingsLayout() {
  const { t } = useT();
  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-black uppercase tracking-tight">{t("settings.title")}</h1>
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
        <SettingsNav />
        <div className="mt-6 min-w-0 lg:mt-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

const LINK =
  "shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground lg:block lg:py-1.5";
const ACTIVE = { className: "bg-muted font-semibold text-foreground" };

/**
 * Desktop: sticky left column with Personal / Empresa / Módulos headings. Mobile: the same links
 * in one horizontally scrollable row (real links: they open in a new tab and read as a list).
 * Selección shows up only once its settings say so, so it never appears and then vanishes.
 */
function SettingsNav() {
  const { t } = useT();
  const { groups } = useSettingsGroups();
  const row = useRef<HTMLDivElement>(null);
  const visible = groups.filter((g) => g.see);
  const ids = visible.map((g) => g.id).join(",");

  // Mobile: keep the active group in view without scrolling the page.
  useEffect(() => {
    const el = row.current;
    const active = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !active || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = Math.max(0, active.offsetLeft - el.offsetLeft - 16);
  }, [ids]);

  return (
    <nav aria-label={t("settings.nav.label")} className="lg:sticky lg:top-24 lg:self-start">
      <div
        ref={row}
        className="-mx-6 flex gap-1 overflow-x-auto border-b border-border px-6 pb-2 lg:mx-0 lg:block lg:space-y-5 lg:overflow-visible lg:border-0 lg:px-0 lg:pb-0"
      >
        {SETTINGS_NAV_SECTIONS.map((section) => {
          const items = visible.filter((g) => g.nav === section);
          if (items.length === 0) return null;
          return (
            <div key={section} className="contents lg:block lg:space-y-1">
              {/* Hidden on mobile, still the list's accessible name. */}
              <p
                id={`settings-nav-${section}`}
                className="hidden px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground lg:block"
              >
                {t(`settings.nav.${section}`)}
              </p>
              {/* role="list": `display: contents` (mobile row) can drop the list semantics. */}
              <ul
                role="list"
                aria-labelledby={`settings-nav-${section}`}
                className="contents lg:block lg:space-y-1"
              >
                {items.map((g) => (
                  <li key={g.id} className="contents lg:block">
                    <Link to={settingsGroupPath(g.id)} className={LINK} activeProps={ACTIVE}>
                      {t(`settings.groups.${g.id}.title`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
