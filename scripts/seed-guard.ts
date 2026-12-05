/**
 * Safety checks of the admin scripts (pure, unit tested). The seed (`admin:seed-demo`) writes 329 fictitious
 * people that can only be removed by deleting the organization, so it refuses a remote
 * project unless confirmed and an organization that already holds real (non-demo) people.
 */

/** Loopback / `.localhost` hosts of a local Supabase stack. */
export function isLocalSupabaseUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "[::1]" ||
    host === "::1" ||
    /^127(\.\d{1,3}){3}$/.test(host)
  );
}

/** Host shown before writing (never the key). */
export function targetHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "(invalid SUPABASE_URL)";
  }
}

export type SeedGuardInput = {
  url: string;
  /** `--remote`: the operator confirmed a non-local project. */
  remote: boolean;
  /** `--force`: the operator accepts mixing demo people with existing non-demo people. */
  force: boolean;
  /** Employees of the org whose external_ref is not a demo ref (real or wizard hires). */
  nonDemoEmployees: number;
};

/**
 * Error message when a write script must not touch `url` (a non-local project without
 * `--remote`), otherwise null. Shared by `admin:bootstrap` and `admin:seed-demo`.
 */
export function remoteGuardError(url: string, remote: boolean, action = "seed it"): string | null {
  if (!isLocalSupabaseUrl(url) && !remote) {
    return `SUPABASE_URL points to ${targetHost(url)}, not a local stack; pass --remote to ${action}`;
  }
  return null;
}

/** Error message when the seed must not run, otherwise null. */
export function seedGuardError(input: SeedGuardInput): string | null {
  const remote = remoteGuardError(input.url, input.remote);
  if (remote) return remote;
  if (input.nonDemoEmployees > 0 && !input.force) {
    return (
      `the organization already has ${input.nonDemoEmployees} non-demo employee(s); demo people ` +
      "can only be removed by deleting the organization. Pass --force to seed it anyway"
    );
  }
  return null;
}
