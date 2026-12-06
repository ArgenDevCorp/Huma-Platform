import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getRequestHeader } from "@tanstack/react-start/server";
import { serverEnv } from "../env";
import { clientIp } from "../request-ip";

const NO_PERSIST = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/**
 * B21 T3 (P6): Supabase Auth stores the User-Agent and the X-Forwarded-For of the call that
 * creates a session in auth.sessions. Every Auth call leaves the Worker, so without this the
 * session list would show the Worker's fetch. The IP is the trusted one (cf-connecting-ip or
 * the socket), never the client's own X-Forwarded-For. Outside a request: no headers.
 */
export function sessionOriginHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    const ua = getRequestHeader("user-agent");
    // eslint-disable-next-line no-control-regex
    if (ua) headers["User-Agent"] = ua.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 400);
  } catch {
    // no request context (scripts)
  }
  const ip = clientIp();
  if (ip) headers["X-Forwarded-For"] = ip;
  return headers;
}

/**
 * Anonymous Auth client (publishable key) for sign-in, refresh and recovery calls.
 * A fresh instance per call: session state is kept in memory only, never shared
 * between requests.
 */
export function createAuthClient(): SupabaseClient {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: NO_PERSIST,
    global: { headers: sessionOriginHeaders() },
  });
}

/** Data API client acting as the signed-in user, so row level security applies. */
export function createUserClient(accessToken: string): SupabaseClient {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: NO_PERSIST,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
