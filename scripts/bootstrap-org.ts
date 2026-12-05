/**
 * Creates an organization (if missing) and an owner invitation, then prints the link.
 *
 *   bun run admin:bootstrap -- --org "Acme" --slug acme --email owner@acme.com
 *
 * Reads SUPABASE_URL and SUPABASE_SECRET_KEY from the shell, `--env-file <path>` or .dev.vars;
 * refuses a non-local SUPABASE_URL without --remote (scripts/seed-guard.ts). APP_URL
 * (default http://localhost:8080) for the link. Never prints secrets. Idempotent: rerunning
 * reuses the organization and replaces the pending owner invitation for that email.
 */
import { parseArgs } from "node:util";
import {
  acceptInviteLink,
  generateInviteToken,
  hashInviteToken,
  inviteExpiry,
} from "../src/server/invitations/tokens";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import { remoteGuardError, targetHost } from "./seed-guard";

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      slug: { type: "string" },
      email: { type: "string" },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  console.log(`target: ${targetHost(url)}`);
  const name = values.org?.trim();
  const slug = values.slug?.trim().toLowerCase();
  const email = values.email?.trim().toLowerCase();
  if (!name || !slug || !email) fail('usage: --org "Name" --slug name --email owner@x.com');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail("slug must be lower-case words joined by -");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("invalid email");

  const guard = remoteGuardError(url, values.remote === true, "write to it");
  if (guard) fail(guard);

  const db = adminClient();

  let { data: org, error } = await db
    .from("organizations")
    .select("id, name")
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail(`reading organization: ${error.message}`);
  if (org) {
    console.log(`organization exists: ${org.name} (${slug})`);
  } else {
    ({ data: org, error } = await db
      .from("organizations")
      .insert({ name, slug })
      .select("id, name")
      .single());
    if (error || !org) fail(`creating organization: ${error?.message}`);
    console.log(`organization created: ${name} (${slug})`);
  }

  // Replace any pending owner invitation for this email so only one link is valid.
  const now = new Date().toISOString();
  const { error: revokeError } = await db
    .from("invitations")
    .update({ revoked_at: now })
    .eq("organization_id", org.id)
    .eq("email", email)
    .is("accepted_at", null)
    .is("revoked_at", null);
  if (revokeError) fail(`revoking previous invitations: ${revokeError.message}`);

  const token = generateInviteToken();
  const { data: invite, error: inviteError } = await db
    .from("invitations")
    .insert({
      organization_id: org.id,
      email,
      role: "owner",
      token_hash: await hashInviteToken(token),
      expires_at: inviteExpiry(),
    })
    .select("id, expires_at")
    .single();
  if (inviteError || !invite) fail(`creating invitation: ${inviteError?.message}`);

  await db.from("audit_log").insert({
    organization_id: org.id,
    action: "invitation.created",
    target_type: "invitation",
    target_id: invite.id,
    metadata: { email, role: "owner", source: "bootstrap" },
  });

  console.log(`owner invitation for ${email} (expires ${invite.expires_at}):`);
  console.log(acceptInviteLink(process.env.APP_URL || "http://localhost:8080", token));
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
