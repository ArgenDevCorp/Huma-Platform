/**
 * B21 T3: the user's own sessions ("Mi cuenta"). Reads and single closes go through the RPCs
 * with the user's token (they check aal2 when the user has TOTP); "close all the others" uses
 * Supabase's `signOut(token, "others")` with the secret key, as the password reset does.
 */
import { clientIp } from "../request-ip";
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import { createUserClient } from "./clients";
import type { Session } from "./session";

export type MySession = {
  id: string;
  createdAt: string;
  lastUsedAt: string;
  userAgent: string | null;
  ip: string | null;
  aal: string | null;
  current: boolean;
};

export type SessionsError = "forbidden" | "failed";

type Row = {
  id: string;
  created_at: string;
  refreshed_at: string | null;
  user_agent: string | null;
  ip: string | null;
  aal: string | null;
  is_current: boolean;
};

function isForbidden(error: { code?: string } | null): boolean {
  return error?.code === "42501";
}

export async function listMySessions(
  session: Session,
): Promise<{ ok: true; sessions: MySession[] } | { ok: false; error: SessionsError }> {
  const { data, error } = await createUserClient(session.accessToken).rpc("list_my_sessions");
  if (error) {
    if (!isForbidden(error)) console.error("auth.sessions.list_failed", error.code ?? "unknown");
    return { ok: false, error: isForbidden(error) ? "forbidden" : "failed" };
  }
  const rows = (data ?? []) as Row[];
  return {
    ok: true,
    sessions: rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      lastUsedAt: r.refreshed_at ?? r.created_at,
      userAgent: r.user_agent,
      ip: r.ip,
      aal: r.aal,
      current: r.is_current,
    })),
  };
}

export async function revokeMySession(
  session: Session,
  sessionId: string,
): Promise<{ ok: true } | { ok: false; error: SessionsError | "not_found" }> {
  const { data, error } = await createUserClient(session.accessToken).rpc("revoke_my_session", {
    p_session_id: sessionId,
    p_ip: clientIp(),
  });
  if (error) {
    if (!isForbidden(error)) console.error("auth.sessions.revoke_failed", error.code ?? "unknown");
    return { ok: false, error: isForbidden(error) ? "forbidden" : "failed" };
  }
  return data === true ? { ok: true } : { ok: false, error: "not_found" };
}

/** Same aal2 rule as the RPCs: probe it with the list before closing everything else. */
export async function revokeOtherSessions(
  session: Session,
): Promise<{ ok: true } | { ok: false; error: SessionsError }> {
  const allowed = await listMySessions(session);
  if (!allowed.ok) return allowed;
  const { error } = await createAdminClient().auth.admin.signOut(session.accessToken, "others");
  if (error) {
    console.error("auth.sessions.revoke_others_failed", error.code ?? "unknown");
    return { ok: false, error: "failed" };
  }
  await writeAudit({
    organizationId: null,
    actorUserId: session.user.id,
    action: "auth.sessions_revoked_others",
    targetType: "user",
    targetId: session.user.id,
  });
  return { ok: true };
}
