/** Portal sections in sidebar order and their visibility (shared by the shell and its tests). */
import type { ComponentType } from "react";
import {
  CalendarDays,
  ClipboardList,
  Home,
  ListChecks,
  Megaphone,
  Plane,
  Users,
} from "lucide-react";

export type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export type PortalNavTo =
  | "/portal"
  | "/portal/tasks"
  | "/portal/requests"
  | "/portal/team"
  | "/portal/directory"
  | "/portal/calendar"
  | "/portal/news"
  | "/portal/profile";

export type PortalNavItem = {
  to: PortalNavTo;
  label: string;
  icon: Icon;
  badge?: number;
  badgeLabel?: string;
};

export type PortalNavState = {
  taskCount: number;
  pendingApprovals: number;
  showTeam: boolean;
  listed: boolean;
};

/** Sections in sidebar order (pure, so the shell and tests share it). */
export function portalNavItems(
  s: PortalNavState,
  t: (k: string, v?: Record<string, string | number>) => string,
): PortalNavItem[] {
  const items: PortalNavItem[] = [{ to: "/portal", label: t("portalUx.nav.home"), icon: Home }];
  if (s.taskCount > 0)
    items.push({
      to: "/portal/tasks",
      label: t("portal.tasks.nav"),
      icon: ListChecks,
      badge: s.taskCount,
      badgeLabel: t("portalUx.nav.pendingBadge", { count: s.taskCount }),
    });
  items.push({
    to: "/portal/requests",
    label: t("absenceRequests.nav.requests"),
    icon: Plane,
  });
  if (s.showTeam)
    items.push({
      to: "/portal/team",
      label: t("absenceRequests.nav.team"),
      icon: Users,
      badge: s.pendingApprovals || undefined,
      badgeLabel: s.pendingApprovals
        ? t("portalUx.nav.approvalsBadge", { count: s.pendingApprovals })
        : undefined,
    });
  if (s.listed)
    items.push(
      { to: "/portal/directory", label: t("directory.nav.directory"), icon: ClipboardList },
      { to: "/portal/calendar", label: t("directory.nav.calendar"), icon: CalendarDays },
      { to: "/portal/news", label: t("portalUx.nav.news"), icon: Megaphone },
    );
  return items;
}
