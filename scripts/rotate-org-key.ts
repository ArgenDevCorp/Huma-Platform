/**
 * Rotates the data key (DEK) or the index key (IK) of one organization
 * (docs/B10-ENCRYPTION.md §4.3).
 *
 *   bun run admin:rotate-org-key -- --org <id> [--purpose data|index] [--dry-run] [--remote --env-file <path>]
 *
 * data:  creates version n+1 (active) and retires n in one transaction, re-encrypts every
 *        envelope of an older version (rows and drafts) and deletes the retired versions once
 *        nothing uses them (the database checks it).
 * index: same with the IK, recomputing every document_hmac (the number is re-sealed with it).
 * Resumable: if a retired key of that purpose still exists, the previous run is continued
 * instead of starting another rotation. Prints ids and counts only.
 */
import { parseArgs } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { KEY_BYTES, keyAad, type KeyPurpose, type MasterWrappers } from "../src/server/crypto/keys";
import { KEY_CACHE_TTL_MS, type OrgKeyRow } from "../src/server/crypto/org-keys";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";
import {
  compensationRows,
  draftRows,
  keyring,
  organizationIds,
  rpc,
  sensitiveRows,
} from "./sensitive-io";
import {
  documentCollisions,
  pinnedKeyVersions,
  planCompensationRotation,
  planDataRotation,
  planDraftRotation,
  planReindex,
  wrappersFromEnv,
} from "./sensitive-plan";

async function keyRows(db: SupabaseClient, org: string, purpose: KeyPurpose) {
  const { data, error } = await db
    .from("org_keys")
    .select("purpose, version, kek_id, wrapped_key, status")
    .eq("organization_id", org)
    .eq("purpose", purpose)
    .returns<OrgKeyRow[]>();
  if (error) fail(`reading org_keys: ${error.message}`);
  return data ?? [];
}

async function startRotation(
  db: SupabaseClient,
  wrappers: MasterWrappers,
  org: string,
  purpose: KeyPurpose,
  from: number,
) {
  const raw = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  try {
    const wrapped = await wrappers.current.wrap(raw, keyAad(org, purpose, from + 1));
    return (await rpc(db, "rotate_org_key", {
      p_org: org,
      p_purpose: purpose,
      p_from_version: from,
      p_wrapped: wrapped,
      p_kek_id: wrappers.current.id,
    })) as number;
  } finally {
    raw.fill(0);
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      purpose: { type: "string", default: "data" },
      "dry-run": { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  const dryRun = values["dry-run"] === true;
  console.log(`target: ${targetHost(url)}${dryRun ? " (dry run: nothing is written)" : ""}`);
  const guard = remoteGuardError(url, values.remote === true, "rotate its keys");
  if (guard) fail(guard);
  if (!values.org) fail("usage: --org <id> [--purpose data|index]");
  const purpose = values.purpose as KeyPurpose;
  if (purpose !== "data" && purpose !== "index") fail("--purpose must be data or index");
  const wrappers = await wrappersFromEnv().catch(() =>
    fail("DATA_MASTER_KEY is missing or invalid for this environment"),
  );
  const db = adminClient();
  const [org] = await organizationIds(db, values.org);

  const rows = await keyRows(db, org, purpose);
  const active = rows.find((r) => r.status === "active");
  if (!active) fail(`org ${org} has no ${purpose} key (nothing to rotate)`);
  const retired = rows.filter((r) => r.status === "retired");
  if (retired.length > 0) {
    console.log(`org ${org}: resuming the rotation to ${purpose} v${active.version}`);
  } else if (dryRun) {
    console.log(`org ${org}: would rotate ${purpose} v${active.version} -> v${active.version + 1}`);
  } else {
    const version = await startRotation(db, wrappers, org, purpose, active.version);
    console.log(`org ${org}: ${purpose} key rotated to v${version}`);
  }

  const ring = await keyring(db, wrappers, org, false);
  if (!ring) fail(`org ${org}: keys missing after rotation`);
  const sensitive = await sensitiveRows(db, org);
  let rowsDone = 0;
  let draftsDone = 0;
  let amountsDone = 0;
  if (purpose === "data") {
    for (const row of sensitive) {
      const plan = await planDataRotation(ring, row);
      if (!plan) continue;
      rowsDone += 1;
      if (dryRun) continue;
      await rpc(db, "reseal_sensitive_row", {
        p_org: org,
        p_employee: plan.employeeId,
        p_expected: plan.expected,
        p_values: plan.values,
        p_reason: "rotated",
      });
    }
    for (const draft of await draftRows(db, org)) {
      const plan = await planDraftRotation(ring, draft);
      if (!plan) continue;
      draftsDone += 1;
      if (dryRun) continue;
      await rpc(db, "reseal_draft", {
        p_org: org,
        p_draft: plan.draftId,
        p_expected: plan.expected,
        p_values: plan.values,
        p_reason: "rotated",
      });
    }
    // B19: salary amounts (compare-and-swap like the sensitive rows). An amount that cannot be
    // opened is reported and skipped; it keeps its key from being deleted below.
    const amounts = await planCompensationRotation(ring, await compensationRows(db, org));
    for (const id of amounts.unreadable) {
      console.error(`org ${org}: amount ${id} cannot be opened: skipped (its key version is kept)`);
    }
    for (const plan of amounts.plans) {
      amountsDone += 1;
      if (dryRun) continue;
      await rpc(db, "reseal_compensation_row", {
        p_org: org,
        p_id: plan.id,
        p_expected: plan.expected,
        p_amount: plan.amount,
        p_reason: "rotated",
      });
    }
  } else {
    const plans = [];
    for (const row of sensitive) {
      const plan = await planReindex(ring, row);
      if (plan) plans.push(plan);
    }
    const planned = new Map(plans.map((p) => [p.employeeId, p.documentHmac]));
    const collisions = documentCollisions(
      sensitive.map((r) => ({
        employeeId: r.employee_id,
        documentHmac: planned.get(r.employee_id) ?? r.document_hmac,
      })),
    );
    if (collisions.length > 0) {
      for (const ids of collisions) console.error(`same document in employees ${ids.join(", ")}`);
      fail("duplicates found: resolve them by hand and run again");
    }
    rowsDone = plans.length;
    if (!dryRun) {
      for (const plan of plans) {
        await rpc(db, "reseal_sensitive_row", {
          p_org: org,
          p_employee: plan.employeeId,
          p_expected: plan.expected,
          p_values: plan.values,
          p_reason: "reindexed",
        });
      }
    }
  }
  console.log(
    `org ${org}: ${rowsDone} rows, ${draftsDone} drafts and ${amountsDone} amounts ${dryRun ? "to update" : "updated"}`,
  );
  if (dryRun) return;

  // Workers cache unwrapped keys for KEY_CACHE_TTL_MS: until that passes, one may still write
  // with the retired version. Wait it out, then re-read (this also catches writes that lost a
  // compare-and-swap) before deleting anything.
  const { data: retiredAt, error: retiredError } = await db
    .from("org_keys")
    .select("retired_at")
    .eq("organization_id", org)
    .eq("purpose", purpose)
    .eq("status", "retired")
    .order("retired_at", { ascending: false })
    .limit(1)
    .returns<{ retired_at: string | null }[]>();
  if (retiredError) fail(`reading org_keys: ${retiredError.message}`);
  const last = retiredAt?.[0]?.retired_at;
  if (last) {
    const wait = Date.parse(last) + KEY_CACHE_TTL_MS + 60_000 - Date.now();
    if (wait > 0) {
      console.log(`waiting ${Math.ceil(wait / 1000)} s for cached keys in the Workers to expire`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  let pending = 0;
  let pinned = new Set<number>();
  if (purpose === "data") {
    for (const row of await sensitiveRows(db, org))
      if (await planDataRotation(ring, row)) pending += 1;
    for (const d of await draftRows(db, org)) if (await planDraftRotation(ring, d)) pending += 1;
    // Readable amounts on an old key are pending; unreadable ones are not (no run can re-seal
    // them) but they pin the key version they name.
    const comps = await compensationRows(db, org);
    const amounts = await planCompensationRotation(ring, comps);
    pending += amounts.plans.length;
    pinned = pinnedKeyVersions(comps, amounts.unreadable);
  } else {
    for (const row of await sensitiveRows(db, org)) if (await planReindex(ring, row)) pending += 1;
  }
  if (pending > 0) fail(`${pending} rows/drafts still use the old key: run again`);
  for (const r of (await keyRows(db, org, purpose)).filter((k) => k.status === "retired")) {
    if (pinned.has(r.version)) {
      console.error(
        `org ${org}: retired ${purpose} v${r.version} kept: unreadable amounts still use it`,
      );
      continue;
    }
    await rpc(db, "delete_retired_org_key", {
      p_org: org,
      p_purpose: purpose,
      p_version: r.version,
    });
    console.log(`org ${org}: retired ${purpose} v${r.version} deleted`);
  }
  console.log(`control: 0 rows/drafts on old ${purpose} keys`);
}

main().catch((error: unknown) => {
  console.error(`error: ${error instanceof Error ? error.message : "unexpected"}`);
  process.exit(1);
});
