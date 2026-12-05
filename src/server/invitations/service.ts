import { getRequestUrl } from "@tanstack/react-start/server";
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import { InvitationError, type AdminContext } from "./context";
import { canGrantRole, type MemberRole } from "./roles";
import { acceptInviteLink, generateInviteToken, hashInviteToken, inviteExpiry } from "./tokens";

export type MemberRow = {
  membershipId: string;
  userId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  role: MemberRole;
  status: "active" | "suspended";
  isSelf: boolean;
};

export type InvitationRow = {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: string;
  createdAt: string;
};

/** Base URL for invite links: APP_URL if set, otherwise the origin of the current request. */
export function appUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL;
  try {
    return getRequestUrl().origin;
  } catch {
    return "http://localhost:8080";
  }
}

export async function listMembers(ctx: AdminContext): Promise<MemberRow[]> {
  const { data, error } = await ctx.db
    .from("memberships")
    .select("id, user_id, role, status")
    .eq("organization_id", ctx.orgId)
    .order("created_at");
  if (error) throw new InvitationError("failed");
  const ids = data.map((m) => m.user_id as string);
  const { data: profiles } = ids.length
    ? await ctx.db.from("profiles").select("user_id, first_name, last_name").in("user_id", ids)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.user_id as string, p]));
  // Emails live in auth.users, which RLS cannot expose. Read them with the admin client,
  // limited to the user ids the caller already saw through RLS.
  const admin = createAdminClient();
  const emails = await Promise.all(
    ids.map(async (uid) => (await admin.auth.admin.getUserById(uid)).data.user?.email ?? null),
  );
  return data.map((m, i) => {
    const p = byId.get(m.user_id as string);
    return {
      membershipId: m.id as string,
      userId: m.user_id as string,
      firstName: (p?.first_name as string | null) ?? null,
      lastName: (p?.last_name as string | null) ?? null,
      email: emails[i],
      role: m.role as MemberRole,
      status: m.status as MemberRow["status"],
      isSelf: m.user_id === ctx.userId,
    };
  });
}

export async function listInvitations(ctx: AdminContext): Promise<InvitationRow[]> {
  const { data, error } = await ctx.db
    .from("invitations")
    .select("id, email, role, expires_at, created_at")
    .eq("organization_id", ctx.orgId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new InvitationError("failed");
  return data.map((r) => ({
    id: r.id as string,
    email: r.email as string,
    role: r.role as MemberRole,
    expiresAt: r.expires_at as string,
    createdAt: r.created_at as string,
  }));
}

export async function createInvitation(
  ctx: AdminContext,
  input: { email: string; role: MemberRole },
): Promise<{ id: string; link: string; expiresAt: string }> {
  if (!canGrantRole(ctx.role, input.role)) throw new InvitationError("forbidden");
  const email = input.email.trim().toLowerCase();
  const token = generateInviteToken();
  const expiresAt = inviteExpiry();
  const { data, error } = await ctx.db
    .from("invitations")
    .insert({
      organization_id: ctx.orgId,
      email,
      role: input.role,
      invited_by: ctx.userId,
      token_hash: await hashInviteToken(token),
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (error || !data) throw new InvitationError("failed");
  await writeAudit({
    orgId: ctx.orgId,
    actorUserId: ctx.userId,
    action: "invitation.created",
    targetType: "invitation",
    targetId: data.id as string,
    metadata: { email, role: input.role },
  });
  return { id: data.id as string, link: acceptInviteLink(appUrl(), token), expiresAt };
}

export async function revokeInvitation(ctx: AdminContext, id: string): Promise<void> {
  const { data, error } = await ctx.db
    .from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", ctx.orgId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .select("id");
  if (error) throw new InvitationError("failed");
  if (!data.length) throw new InvitationError("notFound");
  await writeAudit({
    orgId: ctx.orgId,
    actorUserId: ctx.userId,
    action: "invitation.revoked",
    targetType: "invitation",
    targetId: id,
  });
}

async function updateMembership(
  ctx: AdminContext,
  membershipId: string,
  patch: { role?: MemberRole; status?: "active" | "suspended" },
  action: string,
): Promise<void> {
  const { data: current } = await ctx.db
    .from("memberships")
    .select("id, user_id, role, status")
    .eq("id", membershipId)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (!current) throw new InvitationError("notFound");
  if (current.user_id === ctx.userId) throw new InvitationError("forbidden");
  // Admins never touch owners nor grant above their own role; the database enforces it too.
  if (current.role === "owner" && ctx.role !== "owner") throw new InvitationError("forbidden");
  if (patch.role && !canGrantRole(ctx.role, patch.role)) throw new InvitationError("forbidden");
  const { data, error } = await ctx.db
    .from("memberships")
    .update(patch)
    .eq("id", membershipId)
    .eq("organization_id", ctx.orgId)
    .select("id");
  if (error) throw new InvitationError(error.code === "42501" ? "forbidden" : "failed");
  if (!data.length) throw new InvitationError("notFound");
  await writeAudit({
    orgId: ctx.orgId,
    actorUserId: ctx.userId,
    action,
    targetType: "membership",
    targetId: membershipId,
    metadata: { before: { role: current.role, status: current.status }, after: patch },
  });
}

export function changeMemberRole(ctx: AdminContext, membershipId: string, role: MemberRole) {
  return updateMembership(ctx, membershipId, { role }, "membership.role_changed");
}

export function setMemberStatus(
  ctx: AdminContext,
  membershipId: string,
  status: "active" | "suspended",
) {
  return updateMembership(
    ctx,
    membershipId,
    { status },
    status === "suspended" ? "membership.suspended" : "membership.reactivated",
  );
}
