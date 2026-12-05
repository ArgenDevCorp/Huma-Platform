import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "../env";

const NO_PERSIST = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/**
 * Anonymous Auth client (publishable key) for sign-in, refresh and recovery calls.
 * A fresh instance per call: session state is kept in memory only, never shared
 * between requests.
 */
export function createAuthClient(): SupabaseClient {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: NO_PERSIST,
  });
}

/** Data API client acting as the signed-in user, so row level security applies. */
export function createUserClient(accessToken: string): SupabaseClient {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: NO_PERSIST,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
