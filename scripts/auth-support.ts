/**
 * B21 T14: account support actions for one user (docs/RUNBOOKS.md, "Ingreso y SSO").
 *
 *   bun run admin:auth-support -- --email ana@acme.com --list-identities
 *   bun run admin:auth-support -- --email ana@acme.com --revoke-sessions [--yes]
 *   bun run admin:auth-support -- --email ana@acme.com --delete-passkeys [--yes]
 *
 * Reads SUPABASE_URL and SUPABASE_SECRET_KEY from the shell, `--env-file <path>` or .dev.vars;
 * refuses a non-local SUPABASE_URL without --remote. Prints `target:`, asks to type the email
 * again before any write (unless --yes) and audits every write (organization null, ids and
 * counts only). Never prints tokens, subjects or provider data beyond provider names.
 */
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";

async function confirm(email: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`type the email again to confirm (${email}): `);
    return answer.trim().toLowerCase() === email;
  } finally {
    rl.close();
  }
}

async function findUserId(db: ReturnType<typeof adminClient>, email: string): Promise<string> {
  // listUsers has no email filter: page through (support tool, small volumes).
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`listing users: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) break;
  }
  fail("no user with that email");
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      "list-identities": { type: "boolean", default: false },
      "revoke-sessions": { type: "boolean", default: false },
      "delete-passkeys": { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  console.log(`target: ${targetHost(url)}`);
  const email = values.email?.trim().toLowerCase();
  const actions = ["list-identities", "revoke-sessions", "delete-passkeys"].filter(
    (k) => values[k as "list-identities"],
  );
  if (!email || actions.length !== 1) {
    fail("usage: --email <email> (--list-identities | --revoke-sessions | --delete-passkeys)");
  }
  const writes = actions[0] !== "list-identities";
  const guard = remoteGuardError(url, values.remote === true, writes ? "write to it" : "read it");
  if (guard) fail(guard);

  const db = adminClient();
  const userId = await findUserId(db, email);
  console.log(`user: ${userId}`);

  if (actions[0] === "list-identities") {
    const { data, error } = await db.auth.admin.getUserById(userId);
    if (error || !data.user) fail(`reading user: ${error?.message}`);
    for (const i of data.user.identities ?? []) {
      console.log(
        `identity: ${i.provider} linked ${i.created_at ?? "?"} last ${i.last_sign_in_at ?? "-"}`,
      );
    }
    for (const f of data.user.factors ?? []) {
      console.log(`factor: ${f.factor_type} ${f.status} ${f.created_at}`);
    }
    const { data: passkeys } = await db.auth.admin.passkey
      .listPasskeys({ userId })
      .catch(() => ({ data: null }));
    console.log(`passkeys: ${passkeys?.length ?? 0}`);
    return;
  }

  if (!values.yes && !(await confirm(email))) fail("not confirmed");

  if (actions[0] === "revoke-sessions") {
    const { data, error } = await db.rpc("auth_support_revoke_sessions", { p_user_id: userId });
    if (error) fail(`revoking sessions: ${error.message}`);
    console.log(`sessions revoked: ${data as number}`);
    return;
  }

  const { data: list, error: listError } = await db.auth.admin.passkey.listPasskeys({ userId });
  if (listError) fail(`listing passkeys: ${listError.message}`);
  let removed = 0;
  for (const p of list ?? []) {
    const res = await db.auth.admin.passkey.deletePasskey({ userId, passkeyId: p.id });
    if (!res.error) removed++;
  }
  await db.from("audit_log").insert({
    organization_id: null,
    action: "auth.support_passkeys_deleted",
    target_type: "user",
    target_id: userId,
    metadata: { removed, source: "auth-support" },
  });
  console.log(`passkeys deleted: ${removed} of ${list?.length ?? 0}`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
