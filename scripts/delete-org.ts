/**
 * Deletes one organization for good (end of contract, B10 part B decision 5): every row
 * (public.delete_organization, one transaction: FK cascade, the org's audit_log rows, and a
 * deletion record that stays outside the organization: an audit_log row with organization_id
 * null, ids and counts only), then the storage objects under `<org>/` in every org bucket.
 * Optionally the auth users whose only membership was this organization.
 *
 *   bun run admin:delete-org -- --org <uuid> --dry-run
 *   bun run admin:delete-org -- --org <uuid> --confirm-slug acme --confirm-name "Acme SA" \
 *     --operator maxi --reason contract_end [--delete-orphan-users]
 *
 * Export first (`admin:export-org`). Double confirmation: slug and exact name must match the
 * organization given by id. Idempotent: after the database step, a rerun reports the deletion
 * record and finishes what is left (storage objects; accounts with --delete-orphan-users, from
 * the ids stored in the record).
 * Reads SUPABASE_URL / SUPABASE_SECRET_KEY from the shell, `--env-file <path>` or .dev.vars;
 * refuses a non-local SUPABASE_URL without --remote. Prints only ids and counts.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { ORG_BUCKETS, UUID_PATTERN, deleteConfirmError, orphanUsers } from "./org-lifecycle";
import { remoteGuardError, targetHost } from "./seed-guard";

/** Every object name under `prefix/` (recursive; folders have no id). */
async function listObjects(db: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) fail(`listing ${bucket}: ${error.message}`);
    for (const item of data ?? []) {
      const path = `${prefix}/${item.name}`;
      if (item.id === null) out.push(...(await listObjects(db, bucket, path)));
      else out.push(path);
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function storageInventory(db: SupabaseClient, orgId: string) {
  const inventory: Record<string, string[]> = {};
  for (const bucket of ORG_BUCKETS) inventory[bucket] = await listObjects(db, bucket, orgId);
  return inventory;
}

async function removeObjects(db: SupabaseClient, inventory: Record<string, string[]>) {
  let removed = 0;
  for (const [bucket, paths] of Object.entries(inventory)) {
    for (let i = 0; i < paths.length; i += 100) {
      const batch = paths.slice(i, i + 100);
      const { data, error } = await db.storage.from(bucket).remove(batch);
      if (error) fail(`removing objects from ${bucket}: ${error.message} (rerun to continue)`);
      removed += data?.length ?? 0;
    }
  }
  return removed;
}

async function deletionRecord(db: SupabaseClient, orgId: string) {
  const { data, error } = await db
    .from("audit_log")
    .select("id, created_at, metadata")
    .is("organization_id", null)
    .eq("action", "organization.deleted")
    .eq("target_id", orgId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail(`reading deletion record: ${error.message}`);
  return data;
}

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "confirm-slug": { type: "string" },
      "confirm-name": { type: "string" },
      operator: { type: "string" },
      reason: { type: "string", default: "contract_end" },
      "delete-orphan-users": { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  console.log(`target: ${targetHost(url)}`);
  const orgId = values.org?.trim().toLowerCase() ?? "";
  if (!UUID_PATTERN.test(orgId))
    fail(
      "usage: --org <organization uuid> (--dry-run | --confirm-slug ... --confirm-name ... --operator ...)",
    );
  const dryRun = values["dry-run"] === true;
  const guard = remoteGuardError(
    url,
    values.remote === true,
    dryRun ? "read from it" : "delete from it",
  );
  if (guard) fail(guard);

  const db = adminClient();
  const { data: org, error: orgError } = await db
    .from("organizations")
    .select("id, slug, name")
    .eq("id", orgId)
    .maybeSingle();
  if (orgError) fail(`reading organization: ${orgError.message}`);

  // Already deleted: report the record and finish a partial run (leftover objects, accounts).
  if (!org) {
    const record = await deletionRecord(db, orgId);
    if (!record) fail(`organization ${orgId} not found and no deletion record for it`);
    console.log(
      `organization ${orgId} was already deleted at ${record.created_at} (audit_log #${record.id})`,
    );
    const leftovers = await storageInventory(db, orgId);
    const count = Object.values(leftovers).reduce((n, p) => n + p.length, 0);
    console.log(`leftover storage objects: ${count}`);
    if (count > 0 && !dryRun) console.log(`removed: ${await removeObjects(db, leftovers)}`);
    const recorded = (record.metadata as { orphan_user_ids?: unknown } | null)?.orphan_user_ids;
    const orphans = Array.isArray(recorded) ? recorded.map(String) : [];
    if (values["delete-orphan-users"] && !dryRun) await deleteUsers(db, orphans);
    else console.log(`accounts that only belonged to it (recorded): ${orphans.length}`);
    return;
  }

  console.log(`organization: ${org.slug} (${org.id})`);
  const { data: preview, error: previewError } = await db.rpc("org_deletion_preview", {
    p_organization_id: orgId,
  });
  if (previewError) fail(`preview: ${previewError.message}`);
  const counts = (preview ?? {}) as Record<string, number>;
  for (const [table, n] of Object.entries(counts)) console.log(`  ${table}: ${n}`);

  const inventory = await storageInventory(db, orgId);
  for (const [bucket, paths] of Object.entries(inventory)) {
    console.log(`  storage ${bucket}: ${paths.length} object(s)`);
  }

  // Members and which of them have no other organization (the database recomputes this list
  // inside delete_organization and stores it in the deletion record).
  const { data: orgMembers, error: membersError } = await db
    .from("memberships")
    .select("user_id")
    .eq("organization_id", orgId);
  if (membersError) fail(`reading memberships: ${membersError.message}`);
  const memberIds = (orgMembers ?? []).map((m) => String(m.user_id));
  // B14: users linked to a record of this org through a portal account (read before the
  // cascade deletes the accounts; the database list only covers members).
  const { data: orgAccounts, error: accountsError } = await db
    .from("employee_accounts")
    .select("user_id")
    .eq("organization_id", orgId);
  if (accountsError) fail(`reading employee accounts: ${accountsError.message}`);
  const accountUserIds = (orgAccounts ?? []).map((a) => String(a.user_id));
  const userIds = [...new Set([...memberIds, ...accountUserIds])];
  const { data: allMemberships, error: allError } = userIds.length
    ? await db.from("memberships").select("user_id, organization_id").in("user_id", userIds)
    : { data: [], error: null };
  if (allError) fail(`reading memberships: ${allError.message}`);
  const { data: allAccounts, error: allAccountsError } = accountUserIds.length
    ? await db
        .from("employee_accounts")
        .select("user_id, organization_id, revoked_at")
        .in("user_id", accountUserIds)
    : { data: [], error: null };
  if (allAccountsError) fail(`reading employee accounts: ${allAccountsError.message}`);
  const orphanPreview = orphanUsers(
    userIds,
    (allMemberships ?? []) as { user_id: string; organization_id: string }[],
    orgId,
    (allAccounts ?? []) as {
      user_id: string;
      organization_id: string;
      revoked_at: string | null;
    }[],
  );
  const portalOrphans = orphanPreview.filter((u) => !memberIds.includes(u));
  console.log(
    `  users: ${new Set(memberIds).size} member(s); ${orphanPreview.length} without another organization` +
      (values["delete-orphan-users"]
        ? " (will be deleted)"
        : " (kept; --delete-orphan-users to delete)"),
  );

  if (dryRun) {
    console.log("dry run: nothing deleted");
    return;
  }

  const confirmError = deleteConfirmError({
    org: { id: org.id, slug: org.slug, name: org.name },
    confirmSlug: values["confirm-slug"],
    confirmName: values["confirm-name"],
    operator: values.operator,
    reason: values.reason ?? "contract_end",
  });
  if (confirmError) fail(confirmError);

  // Database first (one transaction): if it fails, nothing is lost and the files are intact.
  // Objects are removed afterwards; a failed removal is finished by a rerun (path above).
  const listed = Object.values(inventory).reduce((n, p) => n + p.length, 0);
  const { data: result, error: deleteError } = await db.rpc("delete_organization", {
    p_organization_id: orgId,
    p_slug: values["confirm-slug"],
    p_operator: values.operator,
    p_reason: values.reason,
    p_storage_objects_deleted: listed,
  });
  if (deleteError) fail(`delete_organization: ${deleteError.message} (nothing was deleted)`);
  const outcome = (result ?? {}) as { audit_rows_deleted?: number; orphan_user_ids?: unknown };
  console.log(
    `organization deleted (${outcome.audit_rows_deleted ?? 0} audit row(s) purged); deletion record written`,
  );

  // Listed objects plus anything uploaded between the listing and the delete.
  console.log(`storage objects removed: ${await removeObjects(db, inventory)}`);
  const late = await storageInventory(db, orgId);
  const lateCount = Object.values(late).reduce((n, p) => n + p.length, 0);
  if (lateCount > 0) console.log(`late storage objects removed: ${await removeObjects(db, late)}`);

  if (values["delete-orphan-users"]) {
    const orphans = Array.isArray(outcome.orphan_user_ids)
      ? outcome.orphan_user_ids.map(String)
      : [];
    await deleteUsers(db, [...new Set([...orphans, ...portalOrphans])]);
  }
}

/**
 * Deletes the accounts that only belonged to the deleted organization. Each one is checked
 * again right before (no membership anywhere: someone may have invited it meanwhile); an
 * account that no longer exists counts as done, so reruns are safe.
 */
async function deleteUsers(db: SupabaseClient, userIds: string[]) {
  let deleted = 0;
  let kept = 0;
  let failed = 0;
  for (const userId of userIds) {
    const { count, error: countError } = await db
      .from("memberships")
      .select("user_id", { count: "exact", head: true })
      .eq("user_id", userId);
    if (countError) {
      console.error(`error: reading memberships of ${userId}: ${countError.message}`);
      failed++;
      continue;
    }
    if ((count ?? 0) > 0) {
      console.log(`user ${userId} kept: now belongs to another organization`);
      kept++;
      continue;
    }
    // B14: a live portal account in another organization keeps the user too.
    const { count: liveAccounts, error: accountsError } = await db
      .from("employee_accounts")
      .select("user_id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("revoked_at", null);
    if (accountsError) {
      console.error(`error: reading employee accounts of ${userId}: ${accountsError.message}`);
      failed++;
      continue;
    }
    if ((liveAccounts ?? 0) > 0) {
      console.log(`user ${userId} kept: has a portal account in another organization`);
      kept++;
      continue;
    }
    const { data: existing } = await db.auth.admin.getUserById(userId);
    if (!existing?.user) {
      deleted++;
      continue;
    }
    const { error } = await db.auth.admin.deleteUser(userId);
    if (error) {
      console.error(`error: deleting user ${userId}: ${error.message} (rerun to retry)`);
      failed++;
    } else {
      deleted++;
    }
  }
  console.log(`users deleted: ${deleted}/${userIds.length}${kept ? `, kept: ${kept}` : ""}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error("error:", error instanceof Error ? error.message : "unexpected failure");
  process.exit(1);
});
