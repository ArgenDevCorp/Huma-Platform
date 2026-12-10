import { Link, Outlet, useNavigate, useRouteContext, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  LayoutDashboard,
  ClipboardList,
  HeartPulse,
  Settings,
  LogOut,
  Calendar as CalendarIcon,
  CalendarOff,
  Users,
  UserMinus,
  FolderOpen,
  Sliders,
  FileText,
  FileSignature,
  Menu,
  type LucideIcon,
  UserRound,
  Network,
  IdCard,
  Receipt,
  BriefcaseBusiness,
  Building2,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

import { HandTick, HandUnderline } from "@/components/brand";
import { HumaLogo } from "@/components/huma-logo";
import { HumiChat } from "@/components/humi-chat";
import { SsoGraceBanner } from "@/components/sso-grace-banner";
import { SsoAccessWatcher } from "@/components/sso-access-watcher";
import { NotificationsPopover } from "@/components/notifications-popover";
import { LanguageSwitcher } from "@/components/language-switcher";
import { OrganizationSwitcher } from "@/components/organization-switcher";
import { useT } from "@/lib/i18n";
import { currentUserFromSession, fullName, initialsOf, setSessionUser } from "@/lib/current-user";
import { logoutFn } from "@/lib/auth.functions";
import {
  clearLegacyAdminStorage,
  clearLegacyFileStorage,
  clearLegacyPeopleStorage,
} from "@/lib/legacy-storage";
import { useOrganizationSettings } from "@/lib/admin/hooks";
import { useModuleAccess } from "@/lib/people/hooks";
import { canFollowLink } from "@/lib/module-links";
import { migrateMenuOrder, type MenuItem } from "@/lib/menu-order";
import type { ModuleAccess } from "@/lib/people/types";
import { setNotificationScope } from "@/lib/notification-store";
import { usePayslipsAvailable } from "@/lib/payslips/hooks";
import { recruitingPilotQuery } from "@/lib/recruiting/pilot-query";
import { getPlatformAdminFn } from "@/lib/platform.functions";
import { clearPeopleCache, scopePeopleCacheToUser } from "@/lib/people/cache-scope";

type NavItem = {
  id: string;
  to: string;
  labelKey: string;
  icon: LucideIcon;
  exact: boolean;
  /** Prefix that marks the item active when it differs from `to` (Selección spans /recruiting). */
  match?: string;
};
const NAV_DEFAULT: NavItem[] = [
  {
    id: "overview",
    to: "/dashboard",
    labelKey: "shell.nav.overview",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    id: "onboarding",
    to: "/dashboard/onboarding",
    labelKey: "shell.nav.onboarding",
    icon: ClipboardList,
    exact: false,
  },
  {
    id: "people",
    to: "/dashboard/people",
    labelKey: "shell.nav.people",
    icon: Users,
    exact: false,
  },
  {
    id: "recruiting",
    to: "/dashboard/recruiting/jobs",
    labelKey: "shell.nav.recruiting",
    icon: BriefcaseBusiness,
    exact: false,
    match: "/dashboard/recruiting",
  },
  {
    id: "org-chart",
    to: "/dashboard/org-chart",
    labelKey: "shell.nav.orgChart",
    icon: Network,
    exact: false,
  },
  {
    id: "documents",
    to: "/dashboard/documents",
    labelKey: "shell.nav.documents",
    icon: FileSignature,
    exact: false,
  },
  {
    // B15: also hidden while PAYSLIPS_ENABLED is off (decision 56).
    id: "payslips",
    to: "/dashboard/payslips",
    labelKey: "shell.nav.payslips",
    icon: Receipt,
    exact: false,
  },
  {
    id: "offboarding",
    to: "/dashboard/offboarding",
    labelKey: "shell.nav.offboarding",
    icon: UserMinus,
    exact: false,
  },
  {
    id: "calendar",
    to: "/dashboard/calendar",
    labelKey: "shell.nav.calendar",
    icon: CalendarIcon,
    exact: false,
  },
  {
    id: "absences",
    to: "/dashboard/absences",
    labelKey: "shell.nav.absences",
    icon: CalendarOff,
    exact: false,
  },
  {
    id: "analytics",
    to: "/dashboard/analytics",
    labelKey: "shell.nav.analytics",
    icon: BarChart3,
    exact: false,
  },
  {
    id: "surveys",
    to: "/dashboard/surveys",
    labelKey: "shell.nav.surveys",
    icon: HeartPulse,
    exact: false,
  },
  {
    id: "templates",
    to: "/dashboard/templates",
    labelKey: "shell.nav.templates",
    icon: FileText,
    exact: false,
  },
  {
    id: "admin",
    to: "/dashboard/admin",
    labelKey: "shell.nav.admin",
    icon: Settings,
    exact: false,
  },
  {
    id: "settings",
    to: "/dashboard/settings",
    labelKey: "shell.nav.settings",
    icon: Sliders,
    exact: false,
  },
];

const ORDER_KEY = "huma-menu-order";

/**
 * Menu visibility (B9 T5): Inicio and Ajustes always (its Preferencias group is for everyone;
 * the other groups check access themselves), Administración only for owner/admin, every other module
 * unless its access is `none`. Only hides links: the server functions enforce access.
 */
function isNavVisible(id: string, access: ModuleAccess, isOrgAdmin: boolean): boolean {
  if (id === "overview" || id === "settings") return true;
  if (id === "admin") return isOrgAdmin;
  if (id === "org-chart") return canFollowLink(access, "/dashboard/org-chart");
  if (id === "people") return canFollowLink(access, "/dashboard/people");
  if (id === "recruiting") return access.recruiting === "view" || access.recruiting === "edit";
  const level = access[id as keyof ModuleAccess];
  return level !== undefined && level !== "none";
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) return JSON.parse(raw) as T;
  } catch {}
  return fallback;
}

export function DashboardShell() {
  const { t } = useT();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [nav, setNav] = useState(NAV_DEFAULT);
  const navigate = useNavigate();
  const { session } = useRouteContext({ from: "/dashboard" });
  const activeSsoMembership = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  );
  const user = currentUserFromSession(session);
  // Registered during render so child effects (which run first) already see it.
  if (typeof window !== "undefined") setSessionUser(user);
  const activeOrg =
    session.memberships.find((m) => m.organizationId === session.activeOrganizationId) ??
    session.memberships[0];
  const isOrgAdmin = activeOrg?.role === "owner" || activeOrg?.role === "admin";
  const access = useModuleAccess();
  const payslipsOn = usePayslipsAvailable().enabled;
  const { data: orgSettings } = useOrganizationSettings();
  const [loggingOut, setLoggingOut] = useState(false);
  const activeOrgId = session.activeOrganizationId ?? null;
  const recruitingPilot = useQuery(
    recruitingPilotQuery(session.user.id, activeOrgId, access.recruiting),
  );
  const recruitingOn = recruitingPilot.isSuccess && recruitingPilot.data === true;
  // HUMA staff only (private.platform_admins); kept out of the reorderable menu.
  const platformAdmin = useQuery({
    queryKey: ["platform-admin", session.user.id],
    queryFn: () => getPlatformAdminFn(),
    retry: false,
    staleTime: 5 * 60_000,
  });
  // Notifications are stored per organization (design 6.1).
  useEffect(() => {
    setNotificationScope(activeOrgId);
  }, [activeOrgId]);
  // People (B2) and files/documents (B3) moved to the database: drop the old browser copies once.
  useEffect(() => {
    clearLegacyPeopleStorage();
    clearLegacyFileStorage();
    clearLegacyAdminStorage();
  }, []);
  const queryClient = useQueryClient();
  // Records the owner of the hydrated people cache (the loader drops it on a user change).
  useEffect(() => {
    scopePeopleCacheToUser(queryClient, session.user.id);
  }, [queryClient, session.user.id]);
  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutFn();
    } finally {
      clearPeopleCache(queryClient);
      await navigate({ to: "/login", replace: true });
    }
  };

  useEffect(() => {
    const applyAll = () => {
      const saved = readLocal<MenuItem[] | null>(ORDER_KEY, null);
      const order = Array.isArray(saved) ? migrateMenuOrder(saved) : null;
      if (order && order.length) {
        const byId = Object.fromEntries(NAV_DEFAULT.map((n) => [n.id, n])) as Record<
          string,
          NavItem
        >;
        const next: NavItem[] = order
          // Ajustes cannot be hidden (it holds the menu preferences themselves).
          .filter((o) => o.enabled !== false || o.id === "settings")
          .map((o) => byId[o.id])
          .filter(Boolean);
        NAV_DEFAULT.forEach((n) => {
          const cfg = order.find((o) => o.id === n.id);
          if (!cfg && !next.find((x) => x.id === n.id)) next.push(n);
        });
        setNav(next);
      }
    };
    applyAll();
    const onEvt = () => applyAll();
    window.addEventListener("huma:settings", onEvt);
    window.addEventListener("storage", onEvt);
    return () => {
      window.removeEventListener("huma:settings", onEvt);
      window.removeEventListener("storage", onEvt);
    };
  }, []);

  // Display name and logo of the active organization (B9); the session name covers a
  // failed settings read.
  const companyName = orgSettings?.displayName || activeOrg?.organizationName || "HUMA";
  const logo = orgSettings?.logoUrl ?? null;
  // Administración is role-only: others see "no access" without the page asking for data.
  const adminBlocked = !isOrgAdmin && pathname.startsWith("/dashboard/admin");
  const initials = (companyName || "HUMA")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  // The same menu is used in the sidebar (desktop) and in the mobile panel.
  const [mobileOpen, setMobileOpen] = useState(false);
  const navLinks = (onNavigate?: () => void) => [
    ...navItems(onNavigate),
    ...(platformAdmin.data !== undefined && platformAdmin.data !== "none"
      ? [
          <Link
            key="platform"
            to="/dashboard/platform"
            onClick={onNavigate}
            className={`mt-3 flex items-center gap-3 rounded-md border-t border-sidebar-border px-3.5 pb-2 pt-4 text-sm transition-colors ${
              pathname.startsWith("/dashboard/platform")
                ? "font-semibold text-ciruela dark:text-crema"
                : "text-sidebar-foreground hover:bg-muted"
            }`}
          >
            <Building2 className="h-4 w-4 shrink-0" />
            {t("platform.nav")}
          </Link>,
        ]
      : []),
  ];
  const navItems = (onNavigate?: () => void) =>
    nav
      .filter((n) => isNavVisible(n.id, access, isOrgAdmin))
      .filter((n) => n.id !== "payslips" || payslipsOn)
      .filter((n) => n.id !== "recruiting" || recruitingOn)
      .map((n) => {
        const active = n.exact ? pathname === n.to : pathname.startsWith(n.match ?? n.to);
        return (
          <Link
            key={n.id}
            to={n.to}
            onClick={onNavigate}
            // Prefix matches (Selección on /recruiting/interviews) are the current section too.
            aria-current={active ? "page" : undefined}
            activeOptions={{ exact: true }}
            className={`flex items-center gap-3 rounded-md px-3.5 py-2 text-sm transition-colors ${
              active
                ? "font-semibold text-ciruela dark:text-crema"
                : "text-sidebar-foreground hover:bg-muted"
            }`}
          >
            {active ? (
              <span className="relative h-4 w-4 shrink-0 rounded-[2px] border-[1.5px] border-ciruela dark:border-crema">
                <HandTick
                  className="absolute -left-[1px] -top-[6px] h-[22px] w-[22px] text-rosa"
                  width={2.4}
                />
              </span>
            ) : (
              <n.icon className="h-4 w-4 shrink-0" />
            )}
            <span className="relative">
              {t(n.labelKey)}
              {active && (
                <HandUnderline
                  className="absolute -bottom-1.5 -left-1 h-2 w-[calc(100%+0.5rem)] text-rosa"
                  width={2}
                />
              )}
            </span>
          </Link>
        );
      });

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="relative z-10 flex flex-col gap-2 border-b border-sidebar-border px-5 py-4">
          <Link to="/" className="flex items-center">
            <HumaLogo size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            {logo ? (
              <img
                src={logo}
                alt={companyName}
                className="h-8 w-8 rounded-md object-contain bg-background/60 p-1"
              />
            ) : (
              <div className="grid h-8 w-8 place-items-center rounded-md bg-primary/15 text-[11px] font-bold text-primary">
                {initials}
              </div>
            )}
            <OrganizationSwitcher
              memberships={session.memberships}
              activeOrganizationId={activeOrg?.organizationId ?? null}
              label={companyName}
            />
          </div>
        </div>
        <nav className="relative z-10 flex-1 space-y-1 overflow-y-auto p-3">{navLinks()}</nav>
        <div className="relative z-10 border-t border-sidebar-border p-4">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-rosa text-ciruela text-sm font-semibold">
              {initialsOf(user)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{fullName(user)}</p>
              <p className="truncate text-xs text-muted-foreground">
                {user.role ? t(`auth.roles.${user.role}`) : session.user.email}
              </p>
            </div>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between gap-2 border-b border-border bg-background/80 px-3 backdrop-blur sm:gap-3 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label={t("shell.openMenu")}
                  className="grid h-10 w-10 place-items-center rounded-full transition-colors hover:bg-muted"
                >
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="flex w-72 flex-col gap-0 bg-sidebar p-0">
                <SheetHeader className="border-b border-sidebar-border px-5 py-4 text-left">
                  <SheetTitle>
                    <HumaLogo size="sm" />
                  </SheetTitle>
                  <SheetDescription asChild>
                    <div className="flex text-foreground">
                      <OrganizationSwitcher
                        memberships={session.memberships}
                        activeOrganizationId={activeOrg?.organizationId ?? null}
                        label={companyName}
                      />
                    </div>
                  </SheetDescription>
                </SheetHeader>
                <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                  {navLinks(() => setMobileOpen(false))}
                </nav>
              </SheetContent>
            </Sheet>
            <Link to="/">
              <HumaLogo size="sm" />
            </Link>
          </div>
          <div className="hidden lg:block" />
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <LanguageSwitcher />
            {/* B14: a member linked to a record of the active org also uses the portal. */}
            {session.employeeAccounts.some((a) => a.organizationId === activeOrgId) ? (
              <Link
                to="/portal"
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:px-3"
              >
                <IdCard className="h-4 w-4" />
                <span className="hidden sm:inline">{t("portal.shell.myPortal")}</span>
              </Link>
            ) : null}
            <NotificationsPopover />
            <Link
              to="/dashboard/account"
              aria-label={t("auth.account.menuLink")}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:px-3"
            >
              <UserRound className="h-4 w-4" />
              <span className="hidden sm:inline">{t("auth.account.menuLink")}</span>
            </Link>
            <button
              type="button"
              onClick={onLogout}
              disabled={loggingOut}
              aria-label={t("shell.logOut")}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60 sm:px-3"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t("shell.logOut")}</span>
            </button>
          </div>
        </header>
        <main className="flex-1 p-6 lg:p-8">
          {adminBlocked ? (
            <div className="mx-auto max-w-lg rounded-md border border-border bg-card p-8 text-center">
              <h1 className="text-2xl">{t("shell.noAccess.title")}</h1>
              <p className="mt-3 text-sm text-muted-foreground">{t("shell.noAccess.admin")}</p>
              <Link
                to="/dashboard"
                className="mt-6 inline-block text-sm font-semibold text-primary hover:underline"
              >
                {t("shell.noAccess.goHome")}
              </Link>
            </div>
          ) : (
            <>
              <SsoGraceBanner
                requiredAt={activeSsoMembership?.ssoRequiredAt ?? null}
                role={activeSsoMembership?.role}
              />
              <SsoAccessWatcher
                userId={session.user.id}
                organizationId={session.activeOrganizationId}
                requiredAt={activeSsoMembership?.ssoRequiredAt ?? null}
                role={activeSsoMembership?.role}
              />
              <Outlet />
            </>
          )}
        </main>
        <HumiChat />
      </div>
    </div>
  );
}
