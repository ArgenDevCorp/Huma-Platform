import { Link, Outlet, useNavigate, useRouteContext, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  LayoutDashboard,
  ClipboardList,
  HeartPulse,
  Settings,
  LogOut,
  Calendar as CalendarIcon,
  Users,
  UserMinus,
  FolderOpen,
  Sliders,
  FileText,
  FileSignature,
  Menu,
  type LucideIcon,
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
import { NotificationsPopover } from "@/components/notifications-popover";
import { LanguageSwitcher } from "@/components/language-switcher";
import { OrganizationSwitcher } from "@/components/organization-switcher";
import { useT } from "@/lib/i18n";
import { currentUserFromSession, fullName, initialsOf, setSessionUser } from "@/lib/current-user";
import { logoutFn } from "@/lib/auth.functions";
import { clearLegacyFileStorage, clearLegacyPeopleStorage } from "@/lib/legacy-storage";
import { setNotificationScope } from "@/lib/notification-store";
import { clearPeopleCache, scopePeopleCacheToUser } from "@/lib/people/cache-scope";

type NavItem = { id: string; to: string; labelKey: string; icon: LucideIcon; exact: boolean };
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
    id: "payroll",
    to: "/dashboard/payroll",
    labelKey: "shell.nav.payroll",
    icon: Users,
    exact: false,
  },
  {
    id: "records",
    to: "/dashboard/records",
    labelKey: "shell.nav.records",
    icon: FolderOpen,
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
const WORKSPACE_LOGO_KEY = "huma-workspace-logo";
const COMPANY_NAME_KEY = "huma-company-name";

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
  const [logo, setLogo] = useState<string | null>(null);
  const [customCompanyName, setCompanyName] = useState<string | null>(null);
  const navigate = useNavigate();
  const { session } = useRouteContext({ from: "/dashboard" });
  const user = currentUserFromSession(session);
  // Registered during render so child effects (which run first) already see it.
  if (typeof window !== "undefined") setSessionUser(user);
  const activeOrg =
    session.memberships.find((m) => m.organizationId === session.activeOrganizationId) ??
    session.memberships[0];
  const [loggingOut, setLoggingOut] = useState(false);
  const activeOrgId = session.activeOrganizationId ?? null;
  // Notifications are stored per organization (design 6.1).
  useEffect(() => {
    setNotificationScope(activeOrgId);
  }, [activeOrgId]);
  // People (B2) and files/documents (B3) moved to the database: drop the old browser copies once.
  useEffect(() => {
    clearLegacyPeopleStorage();
    clearLegacyFileStorage();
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
      const order = readLocal<{ id: string; label: string; enabled?: boolean }[] | null>(
        ORDER_KEY,
        null,
      );
      if (order && order.length) {
        const byId = Object.fromEntries(NAV_DEFAULT.map((n) => [n.id, n])) as Record<
          string,
          NavItem
        >;
        const next: NavItem[] = order
          .filter((o) => o.enabled !== false)
          .map((o) => byId[o.id])
          .filter(Boolean);
        NAV_DEFAULT.forEach((n) => {
          const cfg = order.find((o) => o.id === n.id);
          if (!cfg && !next.find((x) => x.id === n.id)) next.push(n);
        });
        setNav(next);
      }

      setLogo(readLocal<string | null>(WORKSPACE_LOGO_KEY, null));
      setCompanyName(readLocal<string | null>(COMPANY_NAME_KEY, null));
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

  // The organization's name comes from the session; a local override from
  // Settings (still browser-only) takes precedence until settings move server-side.
  // With several organizations the override is ignored: it is not per organization.
  const companyName =
    (session.memberships.length > 1 ? null : customCompanyName) ||
    activeOrg?.organizationName ||
    "HUMA";
  const initials = (companyName || "HUMA")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  // The same menu is used in the sidebar (desktop) and in the mobile panel.
  const [mobileOpen, setMobileOpen] = useState(false);
  const navLinks = (onNavigate?: () => void) =>
    nav.map((n) => {
      const active = n.exact ? pathname === n.to : pathname.startsWith(n.to);
      return (
        <Link
          key={n.id}
          to={n.to}
          onClick={onNavigate}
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
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between gap-3 border-b border-border bg-background/80 px-6 backdrop-blur">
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
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <NotificationsPopover />
            <button
              type="button"
              onClick={onLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" />
              {t("shell.logOut")}
            </button>
          </div>
        </header>
        <main className="flex-1 p-6 lg:p-8">
          <Outlet />
        </main>
        <HumiChat />
      </div>
    </div>
  );
}
