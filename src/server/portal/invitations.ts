/**
 * Employee portal invitations and member links (B14 part A, decisions 2 and 3). The server
 * generates the derived link per item (`newDerivedLink("portal_invite")`) and passes only the
 * nonce and the hash to the RPC, which checks the permission, the record addresses and the
 * quota. Tokens are never stored nor logged.
 */
import type {
  BulkInviteCandidates,
  MemberEmployeeLink,
  PortalAccess,
  PortalInviteAddresses,
  PortalInviteResult,
} from "@/lib/portal/admin-types";
import { newDerivedLink } from "../links";
import { failDb, type PeopleContext } from "../people/context";

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : 0);

export type LinkFactory = typeof newDerivedLink;

export async function createPortalInvitations(
  ctx: PeopleContext,
  items: readonly { employeeId: string; email: string }[],
  makeLink: LinkFactory = newDerivedLink,
): Promise<PortalInviteResult> {
  const payload = await Promise.all(
    items.map(async (item) => {
      const link = await makeLink("portal_invite");
      return {
        employeeId: item.employeeId,
        email: item.email,
        tokenHash: link.tokenHash,
        tokenNonce: link.nonce,
      };
    }),
  );
  const { data, error } = await ctx.db.rpc("create_portal_invitations", {
    p_org: ctx.orgId,
    p_items: payload,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "create_portal_invitations");
  const r = (data ?? {}) as Raw;
  if (r.status === "email_quota_exceeded") {
    return { status: "email_quota_exceeded", available: num(r.available) };
  }
  return { status: "ok", count: Array.isArray(r.items) ? r.items.length : 0 };
}

export async function resendPortalInvitation(ctx: PeopleContext, invitationId: string) {
  const { error } = await ctx.db.rpc("resend_portal_invitation", {
    p_org: ctx.orgId,
    p_invitation: invitationId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "resend_portal_invitation");
}

export async function revokePortalInvitation(ctx: PeopleContext, invitationId: string) {
  const { error } = await ctx.db.rpc("revoke_portal_invitation", {
    p_org: ctx.orgId,
    p_invitation: invitationId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "revoke_portal_invitation");
}

export async function revokeEmployeeAccount(ctx: PeopleContext, employeeId: string) {
  const { error } = await ctx.db.rpc("revoke_employee_account", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "revoke_employee_account");
}

export function toPortalAccess(r: Raw): PortalAccess {
  const account = (r.account ?? null) as Raw | null;
  const inv = (r.invitation ?? null) as Raw | null;
  const status = str(inv?.status);
  return {
    employeeId: str(r.employeeId),
    account: account
      ? {
          origin: account.origin === "member_link" ? "member_link" : "portal_invitation",
          createdAt: str(account.createdAt),
        }
      : null,
    lastRevokedAt: strOrNull(r.lastRevokedAt),
    invitation: inv
      ? {
          id: str(inv.id),
          email: str(inv.email),
          expiresAt: str(inv.expiresAt),
          sendCount: num(inv.sendCount),
          status:
            status === "accepted" || status === "revoked" || status === "expired"
              ? status
              : "pending",
        }
      : null,
  };
}

export async function listPortalAccess(
  ctx: PeopleContext,
  employeeId?: string,
): Promise<PortalAccess[]> {
  const { data, error } = await ctx.db.rpc("list_portal_access", {
    p_org: ctx.orgId,
    p_employee: employeeId ?? null,
  });
  if (error) failDb(error, "list_portal_access");
  return ((data ?? []) as Raw[]).map(toPortalAccess);
}

export async function getInviteAddresses(
  ctx: PeopleContext,
  employeeId: string,
): Promise<PortalInviteAddresses> {
  const { data, error } = await ctx.db.rpc("portal_invite_addresses", {
    p_org: ctx.orgId,
    p_employee: employeeId,
  });
  if (error) failDb(error, "portal_invite_addresses");
  const r = (data ?? {}) as Raw;
  return { work: strOrNull(r.work), personal: strOrNull(r.personal), exited: r.stage === "exited" };
}

export async function getBulkInviteCandidates(ctx: PeopleContext): Promise<BulkInviteCandidates> {
  const { data, error } = await ctx.db.rpc("portal_invite_candidates", { p_org: ctx.orgId });
  if (error) failDb(error, "portal_invite_candidates");
  const r = (data ?? {}) as Raw;
  return {
    available: num(r.available),
    items: ((r.items ?? []) as Raw[]).map((i) => ({
      employeeId: str(i.employeeId),
      name: str(i.name),
      email: str(i.email),
      pending: i.pending === true,
    })),
  };
}

export async function linkMemberEmployee(
  ctx: PeopleContext,
  membershipId: string,
  employeeId: string,
) {
  const { error } = await ctx.db.rpc("link_member_employee", {
    p_org: ctx.orgId,
    p_membership: membershipId,
    p_employee: employeeId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "link_member_employee");
}

export async function unlinkMemberEmployee(ctx: PeopleContext, membershipId: string) {
  const { error } = await ctx.db.rpc("unlink_member_employee", {
    p_org: ctx.orgId,
    p_membership: membershipId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "unlink_member_employee");
}

export async function listMemberEmployeeLinks(ctx: PeopleContext): Promise<MemberEmployeeLink[]> {
  const { data, error } = await ctx.db.rpc("list_member_employee_links", { p_org: ctx.orgId });
  if (error) failDb(error, "list_member_employee_links");
  return ((data ?? []) as Raw[]).map((r) => ({
    membershipId: str(r.membershipId),
    employeeId: str(r.employeeId),
    employeeName: str(r.employeeName),
  }));
}
