import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
import { useT } from "@/lib/i18n";
import { fullName, initialsOf, readCurrentUser, type CurrentUser } from "@/lib/current-user";

// En el servidor no hay localStorage: se arranca con la persona de la demo y se actualiza al montar.
const readCurrentUserSafe = (): CurrentUser => ({
  firstName: "Sofía",
  lastName: "Almeida",
  role: "HR Partner",
});
import { AutoTranslate } from "@/components/auto-translate";

type NavItem = { id: string; to: string; label: string; icon: LucideIcon; exact: boolean };
const NAV_DEFAULT: NavItem[] = [
  { id: "overview", to: "/dashboard", label: "Inicio", icon: LayoutDashboard, exact: true },
  {
    id: "onboarding",
    to: "/dashboard/onboarding",
    label: "Onboarding",
    icon: ClipboardList,
    exact: false,
  },
  { id: "payroll", to: "/dashboard/payroll", label: "Nómina", icon: Users, exact: false },
  { id: "records", to: "/dashboard/records", label: "Legajos", icon: FolderOpen, exact: false },
  {
    id: "documents",
    to: "/dashboard/documents",
    label: "Documentos",
    icon: FileSignature,
    exact: false,
  },
  {
    id: "offboarding",
    to: "/dashboard/offboarding",
    label: "Offboarding",
    icon: UserMinus,
    exact: false,
  },
  {
    id: "calendar",
    to: "/dashboard/calendar",
    label: "Calendarios",
    icon: CalendarIcon,
    exact: false,
  },
  {
    id: "analytics",
    to: "/dashboard/analytics",
    label: "Analytics",
    icon: BarChart3,
    exact: false,
  },
  { id: "surveys", to: "/dashboard/surveys", label: "Encuestas", icon: HeartPulse, exact: false },
  {
    id: "templates",
    to: "/dashboard/templates",
    label: "Plantillas",
    icon: FileText,
    exact: false,
  },
  { id: "admin", to: "/dashboard/admin", label: "Administración", icon: Settings, exact: false },
  { id: "settings", to: "/dashboard/settings", label: "Ajustes", icon: Sliders, exact: false },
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
  const [companyName, setCompanyName] = useState<string>("HUMA");
  const [user, setUser] = useState<CurrentUser>(readCurrentUserSafe);
  useEffect(() => setUser(readCurrentUser()), []);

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
      setCompanyName(readLocal<string>(COMPANY_NAME_KEY, "HUMA"));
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

  const initials = (companyName || "HUMA")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  // El mismo menú se usa en la barra lateral (escritorio) y en el panel del celular.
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
            {t(n.label)}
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
      <AutoTranslate />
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
            <span className="truncate text-sm font-semibold">{companyName}</span>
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
              <p className="truncate text-xs text-muted-foreground">{t(user.role)}</p>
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
                  aria-label={t("Abrir menú")}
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
                  <SheetDescription className="truncate text-sm font-semibold text-foreground">
                    {companyName}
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
            <NotificationsPopover />
            <Link
              to="/login"
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <LogOut className="h-4 w-4" />
              {t("Salir")}
            </Link>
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
