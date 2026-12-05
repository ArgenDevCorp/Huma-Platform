/**
 * Encrypts the legacy plaintext sensitive data (docs/B10-ENCRYPTION.md §7) and runs the
 * control query.
 *
 *   bun run admin:encrypt-sensitive -- [--org <id>] [--dry-run] [--remote --env-file <path>]
 *
 * Needs SUPABASE_URL, SUPABASE_SECRET_KEY and the DATA_MASTER_KEY (+ DATA_MASTER_KEY_ID) of
 * that same environment. Refuses a non-local SUPABASE_URL without --remote. Per organization:
 * creates its keys if missing (not in --dry-run), encrypts every non-envelope value of
 * employee_sensitive and of the drafts, and computes document_hmac. Idempotent: envelopes are
 * skipped and every write is a compare-and-swap (public.reseal_sensitive_row / reseal_draft).
 * Two rows of an org with the same normalized document stop that org before any write (listed by
 * employee id, exit code 1). Prints ids, columns and counts only, never values.
 */
import { parseArgs } from "node:util";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";
import { draftRows, keyring, organizationIds, rpc, sensitiveRows } from "./sensitive-io";
import {
  documentCollisions,
  planDraft,
  planSensitiveRow,
  plaintextDrafts,
  plaintextSensitiveRows,
  wrappersFromEnv,
  type DraftPlan,
  type PlanIssue,
  type RowPlan,
} from "./sensitive-plan";

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  const dryRun = values["dry-run"] === true;
  console.log(`target: ${targetHost(url)}${dryRun ? " (dry run: nothing is written)" : ""}`);
  const guard = remoteGuardError(url, values.remote === true, "encrypt its data");
  if (guard) fail(guard);

  const wrappers = await wrappersFromEnv().catch(() =>
    fail("DATA_MASTER_KEY is missing or invalid (32 bytes, base64) for this environment"),
  );
  console.log(`master key id: ${wrappers.current.id}`);
  const db = adminClient();

  let blocked = false;
  let manual = false;
  const totals = { rows: 0, drafts: 0, fields: 0 };
  for (const org of await organizationIds(db, values.org)) {
    const rows = await sensitiveRows(db, org);
    const drafts = await draftRows(db, org);
    const pendingRows = plaintextSensitiveRows(rows);
    const pendingDrafts = plaintextDrafts(drafts);
    if (pendingRows.length === 0 && pendingDrafts.length === 0) {
      console.log(`org ${org}: nothing to encrypt (${rows.length} rows, ${drafts.length} drafts)`);
      continue;
    }
    // Dry run never creates keys: without them, plan with throwaway keys of the same shape.
    let ring = await keyring(db, wrappers, org, !dryRun);
    if (!ring) {
      ring = await throwawayRing(org);
      console.log(`org ${org}: no keys yet (they would be created)`);
    }

    const plans: RowPlan[] = [];
    const draftPlans: DraftPlan[] = [];
    const issues: PlanIssue[] = [];
    for (const row of rows) {
      const { plan, issues: rowIssues } = await planSensitiveRow(ring, row);
      issues.push(...rowIssues);
      if (plan) plans.push(plan);
    }
    for (const draft of drafts) {
      const { plan, issues: draftIssues } = await planDraft(ring, draft);
      issues.push(...draftIssues);
      if (plan) draftPlans.push(plan);
    }

    // Collisions across the whole org (new and already-stored indexes) before any write.
    const planned = new Map(plans.map((p) => [p.employeeId, p.documentHmac]));
    const collisions = documentCollisions(
      rows.map((r) => ({
        employeeId: r.employee_id,
        documentHmac: planned.has(r.employee_id)
          ? (planned.get(r.employee_id) ?? null)
          : r.document_hmac,
      })),
    );
    if (collisions.length > 0) {
      blocked = true;
      for (const ids of collisions) {
        console.error(`org ${org}: same document in employees ${ids.join(", ")}`);
      }
      console.error(`org ${org}: skipped; resolve the duplicates by hand and run again`);
      continue;
    }
    for (const i of issues) {
      manual = true;
      console.error(`org ${org}: ${i.id} ${i.column}: ${i.reason} (left as is, fix by hand)`);
    }

    const fields = plans.reduce((n, p) => n + Object.keys(p.expected).length, 0);
    console.log(
      `org ${org}: ${plans.length} rows (${fields} fields) and ${draftPlans.length} drafts to encrypt`,
    );
    if (dryRun) continue;
    for (const p of plans) {
      const changed = (await rpc(db, "reseal_sensitive_row", {
        p_org: org,
        p_employee: p.employeeId,
        p_expected: p.expected,
        p_values: p.values,
        p_reason: "encrypted",
      })) as string[];
      if (changed.length < Object.keys(p.expected).length) {
        console.log(`org ${org}: ${p.employeeId} changed meanwhile; run again to finish it`);
      }
      totals.rows += 1;
      totals.fields += changed.length;
    }
    for (const p of draftPlans) {
      await rpc(db, "reseal_draft", {
        p_org: org,
        p_draft: p.draftId,
        p_expected: p.expected,
        p_values: p.values,
        p_reason: "encrypted",
      });
      totals.drafts += 1;
    }
  }

  if (!dryRun) {
    console.log(
      `encrypted: ${totals.rows} rows (${totals.fields} fields), ${totals.drafts} drafts`,
    );
  }
  // Control query (§7), re-read from the database.
  let left = 0;
  for (const org of await organizationIds(db, values.org)) {
    const rows = plaintextSensitiveRows(await sensitiveRows(db, org));
    const drafts = plaintextDrafts(await draftRows(db, org));
    left += rows.length + drafts.length;
    if (rows.length + drafts.length > 0) {
      console.log(
        `control: org ${org}: ${rows.length} rows and ${drafts.length} drafts in plaintext`,
      );
    }
  }
  console.log(`control: ${left} rows/drafts with plaintext sensitive values`);
  if (blocked || manual || (!dryRun && left > 0)) process.exit(1);
}

/** Random, never stored keys: lets --dry-run plan an org that has no keys yet. */
async function throwawayRing(org: string) {
  const { keyringFromRows } = await import("../src/server/crypto/org-keys");
  const { keyAad, secretKeyWrapper, KEY_BYTES } = await import("../src/server/crypto/keys");
  const kek = await secretKeyWrapper(crypto.getRandomValues(new Uint8Array(KEY_BYTES)), "dry-run");
  const wrapped = async (purpose: "data" | "index") =>
    kek.wrap(crypto.getRandomValues(new Uint8Array(KEY_BYTES)), keyAad(org, purpose, 1));
  const ring = await keyringFromRows({ current: kek, previous: null }, org, [
    {
      purpose: "data",
      version: 1,
      kek_id: "dry-run",
      wrapped_key: await wrapped("data"),
      status: "active",
    },
    {
      purpose: "index",
      version: 1,
      kek_id: "dry-run",
      wrapped_key: await wrapped("index"),
      status: "active",
    },
  ]);
  if (!ring) fail("could not build dry-run keys");
  return ring;
}

main().catch((error: unknown) => {
  console.error(`error: ${error instanceof Error ? error.message : "unexpected"}`);
  process.exit(1);
});
