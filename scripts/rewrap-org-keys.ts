/**
 * Re-wraps every org key wrapped with the previous master key (KEK rotation,
 * docs/B10-ENCRYPTION.md §4.3). Data and blind indexes do not change.
 *
 *   bun run admin:rewrap-org-keys -- [--dry-run] [--remote --env-file <path>]
 *
 * Needs DATA_MASTER_KEY[_ID] (the new one) and DATA_MASTER_KEY_PREVIOUS[_ID] (the old one).
 * Idempotent: each update only applies while the row still has the old kek_id. Ends with the
 * control (no row left with a kek_id other than the current one) and exit code 1 otherwise.
 */
import { parseArgs } from "node:util";
import { keyAad, type KeyPurpose } from "../src/server/crypto/keys";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";
import { rpc } from "./sensitive-io";
import { wrappersFromEnv } from "./sensitive-plan";

type Row = {
  organization_id: string;
  purpose: KeyPurpose;
  version: number;
  kek_id: string;
  wrapped_key: string;
};

async function main() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  const dryRun = values["dry-run"] === true;
  console.log(`target: ${targetHost(url)}${dryRun ? " (dry run: nothing is written)" : ""}`);
  const guard = remoteGuardError(url, values.remote === true, "re-wrap its keys");
  if (guard) fail(guard);
  const wrappers = await wrappersFromEnv().catch(() =>
    fail("DATA_MASTER_KEY is missing or invalid for this environment"),
  );
  const db = adminClient();

  const read = async () => {
    const { data, error } = await db
      .from("org_keys")
      .select("organization_id, purpose, version, kek_id, wrapped_key")
      .neq("kek_id", wrappers.current.id)
      .returns<Row[]>();
    if (error) fail(`reading org_keys: ${error.message}`);
    return data ?? [];
  };

  const stale = await read();
  console.log(`current key id: ${wrappers.current.id}; ${stale.length} keys wrapped with another`);
  if (stale.length > 0 && !wrappers.previous) {
    fail("DATA_MASTER_KEY_PREVIOUS and DATA_MASTER_KEY_PREVIOUS_ID are required to re-wrap");
  }
  let done = 0;
  for (const row of stale) {
    if (row.kek_id !== wrappers.previous?.id) {
      console.error(
        `org ${row.organization_id}: ${row.purpose} v${row.version} uses unknown kek_id ${row.kek_id}`,
      );
      continue;
    }
    const aad = keyAad(row.organization_id, row.purpose, row.version);
    let raw: Uint8Array;
    try {
      raw = await wrappers.previous.unwrapRaw(row.wrapped_key, aad);
    } catch {
      fail(
        `org ${row.organization_id}: ${row.purpose} v${row.version} does not unwrap with the previous key`,
      );
    }
    try {
      const wrapped = await wrappers.current.wrap(raw, aad);
      if (!dryRun) {
        await rpc(db, "rewrap_org_key", {
          p_org: row.organization_id,
          p_purpose: row.purpose,
          p_version: row.version,
          p_old_kek_id: row.kek_id,
          p_wrapped: wrapped,
          p_kek_id: wrappers.current.id,
        });
      }
      done += 1;
    } finally {
      raw.fill(0);
    }
  }
  console.log(`${done} keys ${dryRun ? "to re-wrap" : "re-wrapped"}`);
  if (dryRun) return;
  const left = (await read()).length;
  console.log(`control: ${left} keys not wrapped with ${wrappers.current.id}`);
  if (left > 0) process.exit(1);
}

main().catch((error: unknown) => {
  console.error(`error: ${error instanceof Error ? error.message : "unexpected"}`);
  process.exit(1);
});
