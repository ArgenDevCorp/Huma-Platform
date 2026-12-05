/** Shared helpers for admin scripts. Never print secrets. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { normalizeSupabaseUrl } from "../src/server/env";

/** Copies `.dev.vars` into process.env (shell values win). */
export function loadDevVars(): void {
  if (!existsSync(".dev.vars")) return;
  for (const line of readFileSync(".dev.vars", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

export function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

/** Secret-key client (bypasses RLS) from SUPABASE_URL / SUPABASE_SECRET_KEY. */
export function adminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("SUPABASE_URL and SUPABASE_SECRET_KEY are required");
  return createClient(normalizeSupabaseUrl(url), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
