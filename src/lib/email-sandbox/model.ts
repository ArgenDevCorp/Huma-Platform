/** Org mail sandbox (test companies): setting shape and allowlist parsing, shared by UI and server. */
export type EmailSandbox = { enabled: boolean; allowlist: string[] };

export type EmailSandboxCopy = { subject: string; text: string };

export const MAX_SANDBOX_ALLOWLIST = 20;

/** Reason stored on simulated rows (`suppressed` / `org_sandbox`): drives the "Simulado" badge. */
export const SANDBOX_REASON = "org_sandbox";

/**
 * Parses the textarea: one entry per line or comma; `domain` and `@domain` become `*@domain`.
 * Returns null when an entry is not an address or a domain (the RPC validates again).
 */
export function parseAllowlist(input: string): string[] | null {
  const out: string[] = [];
  for (const raw of input.split(/[\n,;]+/)) {
    let entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (!entry.includes("@")) entry = `*@${entry}`;
    else if (entry.startsWith("@")) entry = `*${entry}`;
    if (
      !/^(\*|[^\s@*]+)@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(entry)
    )
      return null;
    if (!out.includes(entry)) out.push(entry);
  }
  return out.length > MAX_SANDBOX_ALLOWLIST ? null : out;
}

/** Inverse of parseAllowlist for display (`*@domain` shown as `domain`). */
export function formatAllowlist(list: readonly string[]): string {
  return list.map((e) => (e.startsWith("*@") ? e.slice(2) : e)).join("\n");
}

export function toEmailSandbox(raw: unknown): EmailSandbox {
  const r = (raw ?? {}) as { enabled?: unknown; allowlist?: unknown };
  return {
    enabled: r.enabled === true,
    allowlist: Array.isArray(r.allowlist)
      ? r.allowlist.filter((x): x is string => typeof x === "string")
      : [],
  };
}
