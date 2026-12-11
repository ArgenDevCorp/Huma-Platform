/**
 * Which sidebar items a person sees. Shared by the shell and "Personalizar menú" (Mi cuenta),
 * so the menu preferences never list an item the sidebar does not show. Pure.
 */
import { canFollowLink } from "@/lib/module-links";
import { canManageNews } from "@/lib/news/types";
import type { ModuleAccess } from "@/lib/people/types";
import { settingsNavVisible } from "@/lib/settings/groups";

/**
 * Menu visibility (B9 T5): Inicio always; Ajustes when the person sees one of its groups (the
 * personal preferences moved to "Mi cuenta", PL-08); Administración only for owner/admin, every
 * other module unless its access is `none`. Only hides links: the server functions enforce access.
 */
export function isNavVisible(id: string, access: ModuleAccess, isOrgAdmin: boolean): boolean {
  if (id === "overview") return true;
  if (id === "settings") return settingsNavVisible(access, isOrgAdmin);
  if (id === "admin") return isOrgAdmin;
  // Company news (portal): owners/admins and members with Inicio at edit.
  if (id === "news") return canManageNews(isOrgAdmin, access.home);
  if (id === "org-chart") return canFollowLink(access, "/dashboard/org-chart");
  if (id === "people") return canFollowLink(access, "/dashboard/people");
  if (id === "recruiting") return access.recruiting === "view" || access.recruiting === "edit";
  const level = access[id as keyof ModuleAccess];
  return level !== undefined && level !== "none";
}

export type NavVisibilityCtx = {
  access: ModuleAccess;
  isOrgAdmin: boolean;
  /** B15: Recibos also needs PAYSLIPS_ENABLED (decision 56). */
  payslipsOn: boolean;
  /** B12: Selección also needs the company pilot. */
  recruitingOn: boolean;
};

/** `isNavVisible` plus the feature switches of Recibos and Selección. */
export function isMenuItemShown(id: string, ctx: NavVisibilityCtx): boolean {
  if (!isNavVisible(id, ctx.access, ctx.isOrgAdmin)) return false;
  if (id === "payslips") return ctx.payslipsOn;
  if (id === "recruiting") return ctx.recruitingOn;
  return true;
}
