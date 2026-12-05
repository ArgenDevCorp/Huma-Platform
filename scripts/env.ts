/** Shared helpers for admin scripts. Never print secrets. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { normalizeSupabaseUrl } from "../src/server/env";

/** Parses KEY=value lines (comments and blank lines ignored, surrounding quotes removed). */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

/** Copies an env file into process.env (shell values win). */
function loadFile(path: string): void {
  for (const [key, value] of Object.entries(parseEnvFile(readFileSync(path, "utf8")))) {
    if (!process.env[key]) process.env[key] = value;
  }
}

/** Copies `.dev.vars` into process.env (shell values win). */
export function loadDevVars(): void {
  if (existsSync(".dev.vars")) loadFile(".dev.vars");
}

/** parseArgs option shared by the admin scripts. */
export const envFileOption = { "env-file": { type: "string" } } as const;

/**
 * Loads `--env-file <path>` (for example staging credentials kept outside the repo) instead
 * of `.dev.vars`. Shell values still win.
 */
export function loadEnv(envFile?: string): void {
  if (envFile === undefined) return loadDevVars();
  if (!existsSync(envFile)) fail(`--env-file ${envFile} not found`);
  loadFile(envFile);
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
