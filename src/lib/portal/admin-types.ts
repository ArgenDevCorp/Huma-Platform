/** HR and admin DTOs of the employee portal (B14 part A). Never carry tokens. */
export type PortalAccess = {
  employeeId: string;
  account: { origin: "portal_invitation" | "member_link"; createdAt: string } | null;
  lastRevokedAt: string | null;
  invitation: {
    id: string;
    email: string;
    expiresAt: string;
    sendCount: number;
    status: "pending" | "accepted" | "revoked" | "expired";
  } | null;
};

export type PortalInviteAddresses = {
  work: string | null;
  personal: string | null;
  exited: boolean;
};

export type PortalInviteResult =
  | { status: "ok"; count: number }
  | { status: "email_quota_exceeded"; available: number };

export type BulkInviteCandidates = {
  /** Invitations that fit in today's mail quota (minus the reserve for automatic mails). */
  available: number;
  items: { employeeId: string; name: string; email: string; pending: boolean }[];
};

export type MemberEmployeeLink = { membershipId: string; employeeId: string; employeeName: string };

/** Bulk invitations above this size may be delayed by the mail provider's daily limit. */
export const BULK_PROVIDER_WARNING = 50;
export const BULK_MAX = 200;
