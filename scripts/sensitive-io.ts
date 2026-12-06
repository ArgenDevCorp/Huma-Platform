/** I/O shared by the encryption maintenance scripts. Never prints values or keys. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MasterWrappers } from "../src/server/crypto/keys";
import { getOrgKeyring, type OrgKeyring } from "../src/server/crypto/org-keys";
import { fail } from "./env";
import { SENSITIVE_SELECT, type DraftRow, type SensitiveRow } from "./sensitive-plan";

const PAGE = 500;

async function fetchAll<T>(
  label: string,
  query: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) fail(`reading ${label}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/** Organization ids to process: `--org <id>` or every organization. */
export async function organizationIds(db: SupabaseClient, org?: string): Promise<string[]> {
  if (org) {
    if (!/^[0-9a-f-]{36}$/i.test(org)) fail("--org must be an organization id (uuid)");
    const { data, error } = await db.from("organizations").select("id").eq("id", org).maybeSingle();
    if (error) fail(`reading organization: ${error.message}`);
    if (!data) fail(`organization ${org} not found`);
    return [org];
  }
  const rows = await fetchAll<{ id: string }>("organizations", (a, b) =>
    db.from("organizations").select("id").order("id").range(a, b),
  );
  return rows.map((r) => r.id);
}

export function sensitiveRows(db: SupabaseClient, org: string): Promise<SensitiveRow[]> {
  return fetchAll<SensitiveRow>("employee_sensitive", (a, b) =>
    db
      .from("employee_sensitive")
      .select(SENSITIVE_SELECT)
      .eq("organization_id", org)
      .order("employee_id")
      .range(a, b)
      .returns<SensitiveRow[]>(),
  );
}

export function draftRows(db: SupabaseClient, org: string): Promise<DraftRow[]> {
  return fetchAll<DraftRow>("employee_drafts", (a, b) =>
    db
      .from("employee_drafts")
      .select("id, payload")
      .eq("organization_id", org)
      .order("id")
      .range(a, b)
      .returns<DraftRow[]>(),
  );
}

/** Keyring with the script's master key (no cache). Fails if existing keys do not unwrap. */
export async function keyring(
  db: SupabaseClient,
  wrappers: MasterWrappers,
  org: string,
  create: boolean,
): Promise<OrgKeyring | null> {
  try {
    return await getOrgKeyring(db, org, { wrappers, create });
  } catch {
    fail(
      `org ${org}: its keys cannot be unwrapped with this DATA_MASTER_KEY (wrong environment or ` +
        `rotated master key: run admin:rewrap-org-keys with DATA_MASTER_KEY_PREVIOUS)`,
    );
  }
}

export async function rpc(db: SupabaseClient, fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) fail(`${fn}: ${error.code ?? ""} ${error.message}`);
  return data as unknown;
}

export type CompensationRow = { id: string; amount: string };

/** B19: salary envelopes of an organization (secret key; never printed). */
export function compensationRows(db: SupabaseClient, org: string): Promise<CompensationRow[]> {
  return fetchAll<CompensationRow>("employee_compensations", (a, b) =>
    db
      .from("employee_compensations")
      .select("id, amount")
      .eq("organization_id", org)
      .order("id")
      .range(a, b)
      .returns<CompensationRow[]>(),
  );
}
