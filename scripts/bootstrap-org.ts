/**
 * Creates an organization (if missing) and an owner invitation, then prints the link.
 *
 *   bun run admin:bootstrap -- --org "Acme" --slug acme --email owner@acme.com
 *
 * Reads SUPABASE_URL and SUPABASE_SECRET_KEY from the shell or .dev.vars; APP_URL
 * (default http://localhost:8080) for the link. Never prints secrets. Idempotent: rerunning
 * reuses the organization and replaces the pending owner invitation for that email.
 */
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  acceptInviteLink,
  generateInviteToken,
  hashInviteToken,
  inviteExpiry,
} from "../src/server/invitations/tokens";

function loadDevVars(): void {
  if (!existsSync(".dev.vars")) return;
  for (const line of readFileSync(".dev.vars", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

async function main() {
  loadDevVars();
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      slug: { type: "string" },
      email: { type: "string" },
    },
  });
  const name = values.org?.trim();
  const slug = values.slug?.trim().toLowerCase();
  const email = values.email?.trim().toLowerCase();
  if (!name || !slug || !email) fail('usage: --org "Name" --slug name --email owner@x.com');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail("slug must be lower-case words joined by -");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("invalid email");

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("SUPABASE_URL and SUPABASE_SECRET_KEY are required");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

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
