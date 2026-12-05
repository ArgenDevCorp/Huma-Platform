import type { SupabaseClient } from "@supabase/supabase-js";
import { getRequestIP, setResponseStatus } from "@tanstack/react-start/server";
import {
  APP_MODULES,
  PEOPLE_ERROR_STATUS,
  type AccessLevel,
  type AppModule,
  type ModuleAccess,
  type PeopleErrorCode,
} from "@/lib/people/types";
import { DEFAULT_TIMEZONE } from "@/lib/org-today";
import { createUserClient } from "../auth/clients";
import type { MemberRole, Session } from "../auth/session";
import { mapDbError, type DbError } from "./errors";

export type PeopleContext = {
  /** Client bound to the user's access token: every query goes through RLS. */
  db: SupabaseClient;
  userId: string;
  orgId: string;
  role: MemberRole;
  timezone: string;
  ip: string | null;
  access: ModuleAccess;
};

export class PeopleError extends Error {
  constructor(public readonly code: PeopleErrorCode) {
    super(code);
    this.name = "PeopleError";
    // Thrown inside server-function handlers: give the response a matching status.
    try {
      setResponseStatus(PEOPLE_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, scripts) there is no response to annotate.
    }
  }
}

/** Throws the PeopleError that matches a PostgREST/RPC error. */
export function failDb(error: DbError, where: string): never {
  const code = mapDbError(error);
  if (code === "failed") console.error(`people: ${where} failed`, error.code, error.message);
  throw new PeopleError(code);
}

const RANK: Record<AccessLevel, number> = { none: 0, view: 1, edit: 2 };

export function meets(access: ModuleAccess, modules: readonly AppModule[], level: AccessLevel) {
  return modules.some((m) => RANK[access[m]] >= RANK[level]);
}

function requestIp(): string | null {
  try {
    const ip = getRequestIP({ xForwardedFor: true }) ?? null;
    // inet column: drop values Postgres would reject (same filter as auth/audit.ts).
    return ip && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : null;
  } catch {
    return null;
  }
}

function accessFor(level: AccessLevel): ModuleAccess {
  return Object.fromEntries(APP_MODULES.map((m) => [m, level])) as ModuleAccess;
}

/**
 * Resolves the caller's people context from the session injected by `authMiddleware`
 * (never re-reads cookies). `"member"` passes for any active membership; otherwise the
 * caller needs `level` on at least one of `modules`.
 */
export async function requireModule(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
): Promise<PeopleContext> {
  const membership = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  );
  if (!membership) throw new PeopleError("forbidden");
  const db = createUserClient(session.accessToken);

  let access: ModuleAccess;
  if (membership.role === "owner" || membership.role === "admin") {
    access = accessFor("edit");
  } else {
    const { data, error } = await db
      .from("module_permissions")
      .select("module, access")
      .eq("membership_id", membership.id);
    if (error) failDb(error, "module_permissions");
    access = accessFor("none");
    for (const row of (data ?? []) as { module: AppModule; access: AccessLevel }[]) {
      if (row.module in access) access[row.module] = row.access;
    }
  }

  if (modules !== "member" && !meets(access, modules, level)) throw new PeopleError("forbidden");

  return {
    db,
    userId: session.user.id,
    orgId: membership.organizationId,
    role: membership.role,
    timezone: membership.organizationTimezone || DEFAULT_TIMEZONE,
    ip: requestIp(),
    access,
  };
}
