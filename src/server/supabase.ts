import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "./env";

/**
 * Admin client: uses the secret key and BYPASSES row level security.
 * Only for trusted server tasks (invitations, jobs, migrations of data).
 * Request-scoped access for users must use a client bound to the user's JWT.
 */
export function createAdminClient(): SupabaseClient {
  return createClient(serverEnv.supabaseUrl, serverEnv.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
