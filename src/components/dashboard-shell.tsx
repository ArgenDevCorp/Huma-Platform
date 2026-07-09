import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  BarChart3, LayoutDashboard, ClipboardList,
  HeartPulse, Settings, LogOut, Calendar as CalendarIcon,
  Users, UserMinus, FolderOpen,
} from "lucide-react";

import { HumaLogo } from "@/components/huma-logo";
import { HeroDecor } from "@/components/hero-decor";
import { NotificationsPopover } from "@/components/notifications-popover";

const nav = [
  { to: "/dashboard", label: "Resumen", icon: LayoutDashboard, exact: true },
  { to: "/dashboard/onboarding", label: "Onboarding", icon: ClipboardList, exact: false },
  { to: "/dashboard/payroll", label: "Nómina", icon: Users, exact: false },
  { to: "/dashboard/records", label: "Legajos", icon: FolderOpen, exact: false },
  { to: "/dashboard/offboarding", label: "Offboarding", icon: UserMinus, exact: false },
  { to: "/dashboard/calendar", label: "Calendarios", icon: CalendarIcon, exact: false },
  { to: "/dashboard/analytics", label: "Analytics", icon: BarChart3, exact: false },
  { to: "/dashboard/surveys", label: "Encuestas", icon: HeartPulse, exact: false },
  { to: "/dashboard/admin", label: "Administración", icon: Settings, exact: false },
] as const;


export function DashboardShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className="flex min-h-screen bg-muted/30">
      <aside className="relative hidden w-64 shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar lg:flex">
        <HeroDecor className="z-0 opacity-60" />
        <div className="relative z-10 flex h-20 items-center border-b border-sidebar-border px-5">
          <Link to="/" className="flex items-center">
            <HumaLogo size="sm" />
          </Link>
        </div>
        <nav className="relative z-10 flex-1 space-y-1 p-3">
          {nav.map((n) => {
            const active = n.exact ? pathname === n.to : pathname.startsWith(n.to);
            return (
              <Link
                key={n.to}
                to={n.to}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-primary/15 text-primary font-medium"
                    : "text-sidebar-foreground hover:bg-sidebar-accent"
                }`}
              >
                <n.icon className="h-4 w-4" />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="relative z-10 border-t border-sidebar-border p-4">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-accent text-accent-foreground text-sm font-medium">SA</div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">Sofía Almeida</p>
              <p className="truncate text-xs text-muted-foreground">Admin de RRHH</p>
            </div>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between gap-3 border-b border-border bg-background/80 px-6 backdrop-blur">
          <div className="lg:hidden">
            <Link to="/"><HumaLogo size="sm" /></Link>
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <NotificationsPopover />
            <Link
              to="/login"
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <LogOut className="h-4 w-4" />
              Salir
            </Link>
          </div>
        </header>
        <main className="flex-1 p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
