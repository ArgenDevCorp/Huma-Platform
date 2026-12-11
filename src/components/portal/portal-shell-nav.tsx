/**
 * Portal app shell navigation: a fixed sidebar on desktop (icons only on tablet), and on mobile a
 * compact top bar plus a bottom tab bar whose "Más" opens a sheet with the rest. Visibility rules
 * are the same as before (B14): "Mis pendientes" only with tasks, "Mi equipo" with reports,
 * approvals or a delegation, directory / calendar / news only once the viewer is listed.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { LayoutDashboard, LogOut, MoreHorizontal, UserRound } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { PersonAvatar } from "@/components/portal/person-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/lib/i18n";
import { orgInitials } from "@/lib/portal/home";
import { cn } from "@/lib/utils";

import type { PortalNavItem, PortalNavTo } from "./nav-items";

function Badge({ n, label, className }: { n: number; label?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-primary-foreground",
        className,
      )}
    >
      <span aria-hidden>{n}</span>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

function OrgMark({
  name,
  logoUrl,
  size = "md",
}: {
  name: string;
  logoUrl: string | null;
  size?: "sm" | "md";
}) {
  const box = size === "sm" ? "h-8 w-8 text-[11px]" : "h-10 w-10 text-xs";
  return logoUrl ? (
    <img
      src={logoUrl}
      alt=""
      className={cn(box, "shrink-0 rounded-lg bg-white object-contain p-0.5")}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        box,
        "grid shrink-0 place-items-center rounded-lg bg-primary font-bold text-primary-foreground",
      )}
    >
      {orgInitials(name)}
    </span>
  );
}

const itemBase =
  "group relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";
const itemActive = "bg-secondary text-foreground hover:bg-secondary";

function useIsActive() {
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  return (to: PortalNavTo) =>
    to === "/portal" ? pathname === "/portal" || pathname === "/portal/" : pathname.startsWith(to);
}

/** Desktop / tablet sidebar. */
export function PortalSidebar({
  items,
  orgName,
  logoUrl,
  orgSwitcher,
  user,
}: {
  items: PortalNavItem[];
  orgName: string;
  logoUrl: string | null;
  orgSwitcher?: React.ReactNode;
  user: React.ReactNode;
}) {
  const { t } = useT();
  const isActive = useIsActive();
  return (
    <aside className="sticky top-0 hidden h-dvh w-[76px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex lg:w-60">
      <div className="flex items-center gap-3 px-4 pb-4 pt-5 lg:px-5">
        <Link
          to="/portal"
          className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <OrgMark name={orgName} logoUrl={logoUrl} />
          <span className="hidden min-w-0 lg:block">
            <span className="block truncate text-sm font-semibold">{orgName}</span>
            <span className="block text-xs text-muted-foreground">
              {t("portal.shell.myPortal")}
            </span>
          </span>
        </Link>
      </div>
      {orgSwitcher ? <div className="hidden px-5 pb-3 lg:block">{orgSwitcher}</div> : null}
      <nav aria-label={t("portalUx.nav.label")} className="flex-1 overflow-y-auto px-3">
        <ul className="space-y-1">
          {items.map((it) => {
            const active = isActive(it.to);
            const I = it.icon;
            return (
              <li key={it.to}>
                <Link
                  to={it.to}
                  aria-current={active ? "page" : undefined}
                  aria-label={it.label}
                  title={it.label}
                  className={cn(itemBase, "justify-center lg:justify-start", active && itemActive)}
                >
                  {active && (
                    <span
                      aria-hidden
                      className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary"
                    />
                  )}
                  <I aria-hidden className="h-[18px] w-[18px] shrink-0" />
                  <span className="hidden flex-1 truncate lg:block">{it.label}</span>
                  {it.badge ? (
                    <Badge
                      n={it.badge}
                      label={it.badgeLabel}
                      className="absolute right-1.5 top-1 lg:static"
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="space-y-3 border-t border-sidebar-border p-3">{user}</div>
    </aside>
  );
}

/** Avatar menu: profile, admin panel, language and log out. */
export function PortalUserMenu({
  firstName,
  lastName,
  showDashboard,
  onLogout,
  loggingOut,
  compact,
}: {
  firstName: string;
  lastName: string;
  showDashboard: boolean;
  onLogout: () => void;
  loggingOut: boolean;
  compact?: boolean;
}) {
  const { t } = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "w-auto justify-center" : "justify-center lg:justify-start",
        )}
        aria-label={t("portalUx.nav.userMenu")}
      >
        <PersonAvatar firstName={firstName || "?"} lastName={lastName} size="sm" />
        {!compact && (
          <span className="hidden min-w-0 flex-1 lg:block">
            <span className="block truncate font-semibold">
              {firstName} {lastName}
            </span>
            <span className="block text-xs text-muted-foreground">{t("portalUx.nav.account")}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={compact ? "bottom" : "top"} className="w-60">
        <DropdownMenuLabel className="truncate">
          {firstName} {lastName}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/portal/profile">
            <UserRound aria-hidden className="h-4 w-4" />
            {t("directory.nav.profile")}
          </Link>
        </DropdownMenuItem>
        {showDashboard && (
          <DropdownMenuItem asChild>
            <Link to="/dashboard">
              <LayoutDashboard aria-hidden className="h-4 w-4" />
              {t("portalUx.nav.dashboard")}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <div className="flex items-center justify-between px-2 py-1.5 text-sm">
          <span className="text-muted-foreground">{t("portalUx.nav.language")}</span>
          <LanguageSwitcher />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={loggingOut} onSelect={onLogout}>
          <LogOut aria-hidden className="h-4 w-4" />
          {t("portal.shell.logOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Mobile: 56px top bar with the org and the avatar menu. */
export function PortalMobileHeader({
  orgName,
  logoUrl,
  user,
}: {
  orgName: string;
  logoUrl: string | null;
  user: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/95 px-4 backdrop-blur md:hidden">
      <Link to="/portal" className="flex min-w-0 items-center gap-2.5">
        <OrgMark name={orgName} logoUrl={logoUrl} size="sm" />
        <span className="truncate text-sm font-semibold">{orgName}</span>
      </Link>
      {user}
    </header>
  );
}

const BOTTOM: PortalNavTo[] = ["/portal", "/portal/requests", "/portal/calendar"];

/** Mobile bottom tab bar: Inicio, Solicitudes, Calendario (when listed) and Más. */
export function PortalBottomBar({
  items,
  showDashboard,
  onLogout,
  loggingOut,
}: {
  items: PortalNavItem[];
  showDashboard: boolean;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  const { t } = useT();
  const isActive = useIsActive();
  const [open, setOpen] = useState(false);
  const main = items.filter((i) => BOTTOM.includes(i.to));
  const more = items.filter((i) => !BOTTOM.includes(i.to));
  const moreBadge = more.reduce((n, i) => n + (i.badge ?? 0), 0);
  const moreActive = more.some((i) => isActive(i.to)) || isActive("/portal/profile");
  const tab =
    "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  return (
    <>
      <nav
        aria-label={t("portalUx.nav.label")}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="flex">
          {main.map((it) => {
            const active = isActive(it.to);
            const I = it.icon;
            return (
              <li key={it.to} className="flex flex-1">
                <Link
                  to={it.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(tab, active ? "text-foreground" : "text-muted-foreground")}
                >
                  <span
                    className={cn(
                      "grid h-7 w-12 place-items-center rounded-full",
                      active && "bg-secondary",
                    )}
                  >
                    <I aria-hidden className="h-5 w-5" />
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={cn(tab, moreActive ? "text-foreground" : "text-muted-foreground")}
            >
              <span
                className={cn(
                  "relative grid h-7 w-12 place-items-center rounded-full",
                  moreActive && "bg-secondary",
                )}
              >
                <MoreHorizontal aria-hidden className="h-5 w-5" />
                {moreBadge > 0 && (
                  <Badge
                    n={moreBadge}
                    label={t("portalUx.nav.pendingBadge", { count: moreBadge })}
                    className="absolute -right-1 -top-1"
                  />
                )}
              </span>
              {t("portalUx.nav.more")}
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>{t("portalUx.nav.more")}</SheetTitle>
          </SheetHeader>
          <ul className="mt-4 space-y-1">
            {more.map((it) => {
              const I = it.icon;
              const active = isActive(it.to);
              return (
                <li key={it.to}>
                  <Link
                    to={it.to}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(itemBase, active && itemActive)}
                  >
                    <I aria-hidden className="h-5 w-5" />
                    <span className="flex-1">{it.label}</span>
                    {it.badge ? <Badge n={it.badge} label={it.badgeLabel} /> : null}
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                to="/portal/profile"
                onClick={() => setOpen(false)}
                aria-current={isActive("/portal/profile") ? "page" : undefined}
                className={cn(itemBase, isActive("/portal/profile") && itemActive)}
              >
                <UserRound aria-hidden className="h-5 w-5" />
                <span className="flex-1">{t("directory.nav.profile")}</span>
              </Link>
            </li>
          </ul>
          <div className="mt-3 space-y-1 border-t border-border pt-3">
            {showDashboard && (
              <Link to="/dashboard" onClick={() => setOpen(false)} className={itemBase}>
                <LayoutDashboard aria-hidden className="h-5 w-5" />
                <span className="flex-1">{t("portalUx.nav.dashboard")}</span>
              </Link>
            )}
            <div className="flex min-h-11 items-center justify-between px-3 text-sm">
              <span className="text-muted-foreground">{t("portalUx.nav.language")}</span>
              <LanguageSwitcher />
            </div>
            <button
              type="button"
              disabled={loggingOut}
              onClick={onLogout}
              className={cn(itemBase, "w-full disabled:opacity-60")}
            >
              <LogOut aria-hidden className="h-5 w-5" />
              <span className="flex-1 text-left">{t("portal.shell.logOut")}</span>
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
