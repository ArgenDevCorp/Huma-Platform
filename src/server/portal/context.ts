/**
 * Employee portal context (B14 part A). The portal organization comes from the
 * `huma-portal-org` cookie only when the user has a live portal account there; otherwise the
 * first account. Without accounts: 403. Never touches `huma-org` (the dashboard's choice).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_TIMEZONE } from "@/lib/org-today";
import { createUserClient } from "../auth/clients";
import { readPortalOrg } from "../auth/cookies";
import type { Session, SessionEmployeeAccount } from "../auth/session";
import { PeopleError } from "../people/context";
import { clientIp } from "../request-ip";

export type PortalContext = {
  /** Client bound to the user's token: portal RPCs check auth.uid() themselves. */
  db: SupabaseClient;
  userId: string;
  orgId: string;
  employeeId: string;
  timezone: string;
  ip: string | null;
};

/** Pure choice of the portal account (exported for tests). */
export function pickPortalAccount(
  accounts: readonly SessionEmployeeAccount[],
  requested: string | undefined,
): SessionEmployeeAccount | null {
  return accounts.find((a) => a.organizationId === requested) ?? accounts[0] ?? null;
}

export function requirePortal(
  session: Session,
  requested: string | undefined = readPortalOrg(),
): PortalContext {
  const account = pickPortalAccount(session.employeeAccounts, requested);
  if (!account) throw new PeopleError("forbidden");
  return {
    db: createUserClient(session.accessToken),
    userId: session.user.id,
    orgId: account.organizationId,
    employeeId: account.employeeId,
    timezone: account.organizationTimezone || DEFAULT_TIMEZONE,
    ip: clientIp(),
  };
}
