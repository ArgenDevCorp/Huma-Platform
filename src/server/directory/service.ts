/**
 * Portal company directory, calendar and news reads (portal accounts), plus the company
 * directory settings (owner/admin) and the HR directory contact (records). Every rule lives in
 * the database RPCs; this layer only calls them and parses the payloads.
 */
import {
  toDirectoryContact,
  toDirectoryProfile,
  toDirectorySettings,
  toPortalCalendar,
  toPortalDirectory,
} from "@/lib/directory/logic";
import type {
  DirectoryContact,
  DirectoryProfile,
  DirectoryProfilePatch,
  DirectorySettings,
  PortalCalendar,
  PortalDirectory,
} from "@/lib/directory/types";
import { toCompanyPosts, type CompanyPost } from "@/lib/news/types";
import { failDb, type PeopleContext } from "../people/context";
import type { PortalContext } from "../portal/context";

type Ctx = Pick<PortalContext, "db" | "orgId" | "ip"> | Pick<PeopleContext, "db" | "orgId" | "ip">;

async function rpc(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data;
}

// Portal ---------------------------------------------------------------------------------------

export async function getPortalDirectory(ctx: PortalContext): Promise<PortalDirectory> {
  return toPortalDirectory(await rpc(ctx, "portal_directory", { p_org: ctx.orgId }));
}

export async function getDirectoryProfile(ctx: PortalContext): Promise<DirectoryProfile> {
  return toDirectoryProfile(await rpc(ctx, "portal_directory_profile", { p_org: ctx.orgId }));
}

export async function saveDirectoryProfile(
  ctx: PortalContext,
  patch: DirectoryProfilePatch,
): Promise<DirectoryProfile> {
  return toDirectoryProfile(
    await rpc(ctx, "portal_save_directory_profile", {
      p_org: ctx.orgId,
      p_patch: patch,
      p_ip: ctx.ip,
    }),
  );
}

export async function getPortalCalendar(
  ctx: PortalContext,
  from: string,
  to: string,
): Promise<PortalCalendar> {
  return toPortalCalendar(
    await rpc(ctx, "portal_calendar", { p_org: ctx.orgId, p_from: from, p_to: to }),
  );
}

export async function getPortalPosts(ctx: PortalContext): Promise<CompanyPost[]> {
  return toCompanyPosts(await rpc(ctx, "portal_company_posts", { p_org: ctx.orgId, p_limit: 20 }));
}

// Dashboard ------------------------------------------------------------------------------------

export async function getDirectorySettings(ctx: PeopleContext): Promise<DirectorySettings> {
  return toDirectorySettings(await rpc(ctx, "get_portal_directory_settings", { p_org: ctx.orgId }));
}

export async function saveDirectorySettings(
  ctx: PeopleContext,
  patch: Partial<DirectorySettings>,
): Promise<DirectorySettings> {
  return toDirectorySettings(
    await rpc(ctx, "save_portal_directory_settings", {
      p_org: ctx.orgId,
      p_patch: patch,
      p_ip: ctx.ip,
    }),
  );
}

export async function getDirectoryContact(
  ctx: PeopleContext,
  employeeId: string,
): Promise<DirectoryContact> {
  return toDirectoryContact(
    await rpc(ctx, "get_employee_directory_contact", { p_org: ctx.orgId, p_employee: employeeId }),
  );
}

export async function updateDirectoryContact(
  ctx: PeopleContext,
  employeeId: string,
  whatsapp: string | null,
): Promise<DirectoryContact> {
  return toDirectoryContact(
    await rpc(ctx, "update_employee_directory_contact", {
      p_org: ctx.orgId,
      p_employee: employeeId,
      p_whatsapp: whatsapp,
      p_ip: ctx.ip,
    }),
  );
}
