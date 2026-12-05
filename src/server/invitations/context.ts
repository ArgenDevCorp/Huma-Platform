import type { SupabaseClient } from "@supabase/supabase-js";
import { createUserClient } from "../auth/clients";
import { setResponseStatus } from "@tanstack/react-start/server";
import { AuthError, requireSession } from "../auth/session";
import { getMfaState } from "../auth/mfa";
import type { MemberRole } from "./roles";

export type AdminContext = {
  /** Client bound to the user's access token: every query goes through RLS. */
  db: SupabaseClient;
  userId: string;
  orgId: string;
  role: MemberRole;
};

const STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  notFound: 404,
  invalid: 400,
  notDerivable: 409,
  rateLimited: 429,
  failed: 500,
} as const;

export class InvitationError extends Error {
  constructor(public readonly code: keyof typeof STATUS) {
    super(code);
    this.name = "InvitationError";
    // Thrown only inside server-function handlers: give the response a matching status.
    try {
      setResponseStatus(STATUS[code]);
    } catch {
      // Outside a request (unit tests, scripts) there is no response to annotate.
    }
  }
}

/**
 * Resolves the caller as an active owner/admin of the active organization, reusing the
 * session helper (cookie refresh/rotation and active-org validation happen there).
 */
export async function requireOrgAdmin(): Promise<AdminContext> {
  let session;
  try {
    session = await requireSession();
  } catch (e) {
    if (e instanceof AuthError) throw new InvitationError("unauthenticated");
    throw e;
  }
  const membership = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  );
  if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
    throw new InvitationError("forbidden");
  }
  // B10 A4: these functions do not go through `authMiddleware`, so the pending MFA step
  // (challenge, or forced enrollment) is checked here too. Without it a password-only
  // session of an admin with a factor could manage members and invitations.
  let step;
  try {
    step = (await getMfaState(session)).step;
  } catch {
    console.error("invitations.mfa.state_error");
    throw new InvitationError("forbidden");
  }
  if (step !== "ok") throw new InvitationError("forbidden");
  return {
    db: createUserClient(session.accessToken),
    userId: session.user.id,
    orgId: membership.organizationId,
    role: membership.role,
  };
}
