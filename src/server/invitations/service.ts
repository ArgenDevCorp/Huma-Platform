import { getRequestUrl } from "@tanstack/react-start/server";
import { compactMatrix, mapOrgMember } from "@/lib/admin/mapping";
import type { PermissionMatrix } from "@/lib/admin/types";
import { writeAudit } from "./audit";
import { InvitationError, type AdminContext } from "./context";
import { canGrantRole, type MemberRole } from "./roles";
import { sendSoon } from "../email/send-now";
import { clientIp } from "../request-ip";
import { acceptInviteLink, inviteExpiry, inviteLinkFromNonce, newInviteLink } from "./tokens";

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
  /** Derived links (B4) can be copied and re-sent; links issued before B4 cannot. */
  derivable: boolean;
};

/** Base URL for invite links: APP_URL if set, otherwise the origin of the current request. */
export function appUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  try {
    return getRequestUrl().origin;
  } catch {
    return "http://localhost:8080";
  }
}

/**
 * Members of the active organization in one call: `list_org_members` (security definer,
 * owner/admin only) returns role, status, names and the email read from auth.users.
 */
export async function listMembers(ctx: AdminContext): Promise<MemberRow[]> {
  const { data, error } = await ctx.db.rpc("list_org_members", { p_org: ctx.orgId });
  if (error) throw new InvitationError(error.code === "42501" ? "forbidden" : "failed");
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const m = mapOrgMember(r, ctx.userId);
    return {
      membershipId: m.membershipId,
      userId: m.userId,
      firstName: m.firstName,
      lastName: m.lastName,
      email: m.email,
      role: m.role,
      status: m.status,
      isSelf: m.isSelf,
    };
  });
}

export async function listInvitations(ctx: AdminContext): Promise<InvitationRow[]> {
  const { data, error } = await ctx.db
    .from("invitations")
    .select("id, email, role, expires_at, created_at, token_nonce")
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
    derivable: typeof r.token_nonce === "string",
  }));
}

/** Maps the PostgREST error of an invitation RPC to an InvitationError code. */
function rpcError(error: { code?: string; message?: string }): InvitationError {
  if (error.code === "42501") return new InvitationError("forbidden");
  if (error.code === "P0002") return new InvitationError("notFound");
  if (error.code === "P0001" && error.message === "rate_limited") {
    return new InvitationError("rateLimited");
  }
  if (error.code === "P0001" && error.message === "link_not_derivable") {
    return new InvitationError("notDerivable");
  }
  if (error.code === "P0001") return new InvitationError("notFound");
  if (error.code === "22023") return new InvitationError("invalid");
  return new InvitationError("failed");
}

/**
 * Creates the invitation and enqueues its mail in one transaction (`create_invitation`), then
 * tries to send it right away (the cron retries). The link stays available to copy because it
 * is derived from the stored nonce.
 */
export async function createInvitation(
  ctx: AdminContext,
  input: { email: string; role: MemberRole; permissions?: PermissionMatrix },
): Promise<{ id: string; link: string; expiresAt: string; emailQueued: boolean }> {
  if (!canGrantRole(ctx.role, input.role)) throw new InvitationError("forbidden");
  // Owners and admins have full access by role: a matrix for them is meaningless.
  const hasMatrix = input.role === "leader" || input.role === "member";
  const permissions = hasMatrix ? compactMatrix(input.permissions ?? {}) : {};
  const email = input.email.trim().toLowerCase();
  const { nonce, token, tokenHash } = await newInviteLink();
  const expiresAt = inviteExpiry();
  const { data, error } = await ctx.db.rpc("create_invitation", {
    p_org: ctx.orgId,
    p_email: email,
    p_role: input.role,
    p_permissions: permissions,
    p_token_hash: tokenHash,
    p_token_nonce: nonce,
    p_expires_at: expiresAt,
    p_send: true,
    p_ip: clientIp(),
  });
  if (error) throw rpcError(error);
  const result = (data ?? {}) as { id?: string; outboxId?: string | null };
  if (!result.id) throw new InvitationError("failed");
  await sendSoon(result.outboxId);
  // The link shown to the admin carries the same token the mail will carry.
  return {
    id: result.id,
    link: acceptInviteLink(appUrl(), token),
    expiresAt,
    emailQueued: !!result.outboxId,
  };
}

/** Re-sends a pending invitation by mail (`resend_invitation`: 3 per invitation per day). */
export async function resendInvitation(ctx: AdminContext, id: string): Promise<void> {
  const { data, error } = await ctx.db.rpc("resend_invitation", {
    p_org: ctx.orgId,
    p_invitation: id,
    p_ip: clientIp(),
  });
  if (error) throw rpcError(error);
  await sendSoon(typeof data === "string" ? data : null);
}

/** Recomputes the link of a pending invitation (owner/admin; RLS scopes the read). */
export async function getInvitationLink(ctx: AdminContext, id: string): Promise<{ link: string }> {
  const { data, error } = await ctx.db
    .from("invitations")
    .select("id, role, token_nonce")
    .eq("id", id)
    .eq("organization_id", ctx.orgId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new InvitationError("failed");
  if (!data) throw new InvitationError("notFound");
  // Same rule as creating or re-sending it: only owners hand out an owner invitation.
  if (data.role === "owner" && ctx.role !== "owner") throw new InvitationError("forbidden");
  if (typeof data.token_nonce !== "string") throw new InvitationError("notDerivable");
  return { link: await inviteLinkFromNonce(appUrl(), data.token_nonce) };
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
