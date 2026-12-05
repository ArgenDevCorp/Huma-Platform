/**
 * Admin services (B9). Every write goes through a `security definer` RPC called with the
 * user's token, so the database re-checks the permission and writes the audit row in the
 * same transaction. The context guard has already run (403 before any read).
 */
import {
  ORG_SETTINGS_COLUMNS,
  mapCatalog,
  mapOrgMember,
  mapOrganizationSettings,
  toFullMatrix,
} from "@/lib/admin/mapping";
import type { OrganizationSettingsPatch } from "@/lib/admin/schemas";
import type {
  AdminCatalog,
  FullPermissionMatrix,
  OrgMemberRow,
  OrganizationSettings,
  PermissionMatrix,
} from "@/lib/admin/types";
import { fetchAllPages } from "../people/roster";
import { logoObjectPath, logoPublicUrl, removeLogo, uploadLogo, validateLogo } from "./branding";
import { isOrgAdmin, type AdminCtx } from "./context";
import { AdminError, failAdmin } from "./errors";

type Raw = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Members and permissions
// ---------------------------------------------------------------------------

export async function listOrgMembers(ctx: AdminCtx): Promise<OrgMemberRow[]> {
  const { data, error } = await ctx.db.rpc("list_org_members", { p_org: ctx.orgId });
  if (error) failAdmin(error, "list_org_members");
  return ((data ?? []) as Raw[]).map((r) => mapOrgMember(r, ctx.userId));
}

export async function setMemberPermissions(
  ctx: AdminCtx,
  input: { membershipId: string; permissions: PermissionMatrix },
): Promise<{ permissions: FullPermissionMatrix }> {
  // Every module present: `none` deletes rows the member may already have.
  const { data, error } = await ctx.db.rpc("set_member_permissions", {
    p_org: ctx.orgId,
    p_membership: input.membershipId,
    p_permissions: toFullMatrix(input.permissions),
    p_ip: ctx.ip,
  });
  if (error) failAdmin(error, "set_member_permissions");
  return { permissions: toFullMatrix(data) };
}

// ---------------------------------------------------------------------------
// Organization settings
// ---------------------------------------------------------------------------

export async function getOrganizationSettings(ctx: AdminCtx): Promise<OrganizationSettings> {
  const { data, error } = await ctx.db
    .from("organizations")
    .select(ORG_SETTINGS_COLUMNS)
    .eq("id", ctx.orgId)
    .maybeSingle();
  if (error) failAdmin(error, "organization settings");
  if (!data) throw new AdminError("not_found");
  const row = data as unknown as Raw;
  return mapOrganizationSettings(
    row,
    logoPublicUrl(row.logo_path as string | null),
    isOrgAdmin(ctx),
  );
}

export async function updateOrganizationSettings(
  ctx: AdminCtx,
  patch: OrganizationSettingsPatch,
): Promise<OrganizationSettings> {
  const body = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  const { error } = await ctx.db.rpc("update_organization_settings", {
    p_org: ctx.orgId,
    p_patch: body,
    p_ip: ctx.ip,
  });
  if (error) failAdmin(error, "update_organization_settings");
  return getOrganizationSettings(ctx);
}

export async function uploadOrganizationLogo(
  ctx: AdminCtx,
  file: File,
): Promise<{ logoUrl: string | null }> {
  const logo = await validateLogo(file);
  const path = logoObjectPath(ctx.orgId, logo.ext);
  await uploadLogo(path, logo);
  const { data, error } = await ctx.db.rpc("set_organization_logo", {
    p_org: ctx.orgId,
    p_object_path: path,
    p_ip: ctx.ip,
  });
  if (error) {
    await removeLogo(ctx.orgId, path);
    failAdmin(error, "set_organization_logo");
  }
  const previous = typeof data === "string" ? data : null;
  if (previous && previous !== path) await removeLogo(ctx.orgId, previous);
  return { logoUrl: logoPublicUrl(path) };
}

// ---------------------------------------------------------------------------
// Departments and locations
// ---------------------------------------------------------------------------

export async function listCatalog(ctx: AdminCtx): Promise<AdminCatalog> {
  const [departments, locations] = await Promise.all([
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("departments")
        .select("id, name, archived_at")
        .eq("organization_id", ctx.orgId)
        .order("name")
        .order("id")
        .range(from, to)
        .returns<Raw[]>(),
    ),
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("locations")
        .select("id, country, city, archived_at")
        .eq("organization_id", ctx.orgId)
        .order("country")
        .order("city")
        .order("id")
        .range(from, to)
        .returns<Raw[]>(),
    ),
  ]);
  return mapCatalog(departments, locations);
}

export async function upsertDepartment(
  ctx: AdminCtx,
  input: { id?: string | null; name: string },
): Promise<{ id: string }> {
  const { data, error } = await ctx.db.rpc("upsert_department", {
    p_org: ctx.orgId,
    p_id: input.id ?? null,
    p_name: input.name,
    p_ip: ctx.ip,
  });
  if (error) failAdmin(error, "upsert_department");
  return { id: String(data) };
}

export async function upsertLocation(
  ctx: AdminCtx,
  input: { id?: string | null; country: string; city: string },
): Promise<{ id: string }> {
  const { data, error } = await ctx.db.rpc("upsert_location", {
    p_org: ctx.orgId,
    p_id: input.id ?? null,
    p_country: input.country,
    p_city: input.city,
    p_ip: ctx.ip,
  });
  if (error) failAdmin(error, "upsert_location");
  return { id: String(data) };
}

export async function setCatalogArchived(
  ctx: AdminCtx,
  kind: "department" | "location",
  input: { id: string; archived: boolean },
): Promise<void> {
  const rpc = kind === "department" ? "set_department_archived" : "set_location_archived";
  const { error } = await ctx.db.rpc(rpc, {
    p_org: ctx.orgId,
    p_id: input.id,
    p_archived: input.archived,
    p_ip: ctx.ip,
  });
  if (error) failAdmin(error, rpc);
}
