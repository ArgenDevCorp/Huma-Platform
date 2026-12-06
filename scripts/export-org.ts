/**
 * Exports one organization to a ZIP (CSV per table + uploaded files + manifest.json), for the
 * "export at the end of the contract" promise (B10 part B, decision 5).
 *
 *   bun run admin:export-org -- --org <uuid> --out /outside/the/repo/acme.zip
 *
 * - Sensitive data (employee_sensitive, sensitive draft keys) is decrypted with the master key
 *   of the target environment (DATA_MASTER_KEY[_ID] + optional _PREVIOUS[_ID]; same values as
 *   the Worker secrets, see docs/plan/PENDIENTES-USUARIO.md). Without a usable key and with
 *   encrypted data the script refuses, unless `--without-sensitive` (those columns are left
 *   empty and manifest.json says so). Values that fail to decrypt are listed in the manifest
 *   and the script exits with code 2.
 * - Never exported: org_keys, token hashes/nonces, document_hmac, idempotency keys.
 * - `--out` must be a new .zip outside the repository: the file holds decrypted personal data.
 *   Hand it over through a secure channel and delete your copy afterwards.
 * - Read-only. Reads SUPABASE_URL / SUPABASE_SECRET_KEY from the shell, `--env-file <path>` or
 *   .dev.vars; refuses a non-local SUPABASE_URL without --remote. Never prints secrets or
 *   personal data (only ids and counts).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, unlinkSync, writeSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { masterWrappersFrom, type MasterWrappers } from "../src/server/crypto/keys";
import { getOrgKeyring, type OrgKeyring } from "../src/server/crypto/org-keys";
import {
  ENCRYPTED_SENSITIVE_FIELDS,
  SENSITIVE_COLUMN,
  draftHasEnvelopes,
  keyLookup,
  openDraft,
  openSensitiveRow,
} from "../src/server/crypto/sensitive";
import { openAmount } from "../src/server/crypto/compensation";
import { isEnvelope } from "../src/server/crypto/envelope";
import { adminClient, envFileOption, fail, loadEnv } from "./env";
import {
  EXPORT_TABLES,
  UUID_PATTERN,
  ZipWriter,
  exportOutError,
  rowsToCsv,
  storedFileEntry,
  type ExportTable,
} from "./org-lifecycle";
import { remoteGuardError, targetHost } from "./seed-guard";

const PAGE = 1000;
type Row = Record<string, unknown>;

async function selectAll(
  db: SupabaseClient,
  spec: ExportTable,
  filter: { column: string; values: string[] },
): Promise<Row[]> {
  if (filter.values.length === 0) return [];
  const out: Row[] = [];
  if (spec.viaRpc) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.rpc("org_export_email_rows", {
        p_organization_id: filter.values[0],
        p_table: spec.table,
        p_offset: from,
        p_limit: PAGE,
      });
      if (error) fail(`reading ${spec.table}: ${error.message}`);
      out.push(...((data as Row[]) ?? []));
      if (!data || (data as Row[]).length < PAGE) break;
    }
    return out;
  }
  // `in` filters go in chunks to keep the URL short.
  const chunks: string[][] = [];
  for (let i = 0; i < filter.values.length; i += 100) chunks.push(filter.values.slice(i, i + 100));
  for (const chunk of chunks) {
    for (let from = 0; ; from += PAGE) {
      let q = db.from(spec.table).select("*").in(filter.column, chunk);
      for (const col of spec.orderBy) q = q.order(col, { ascending: true });
      const { data, error } = await q.range(from, from + PAGE - 1);
      if (error) fail(`reading ${spec.table}: ${error.message}`);
      out.push(...((data as Row[]) ?? []));
      if (!data || data.length < PAGE) break;
    }
  }
  return out;
}

function masterConfig() {
  return {
    key: process.env.DATA_MASTER_KEY?.trim() || undefined,
    keyId: process.env.DATA_MASTER_KEY_ID?.trim() || undefined,
    previousKey: process.env.DATA_MASTER_KEY_PREVIOUS?.trim() || undefined,
    previousKeyId: process.env.DATA_MASTER_KEY_PREVIOUS_ID?.trim() || undefined,
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      out: { type: "string" },
      "without-sensitive": { type: "boolean", default: false },
      remote: { type: "boolean", default: false },
      ...envFileOption,
    },
  });
  loadEnv(values["env-file"]);
  const url = process.env.SUPABASE_URL ?? "";
  console.log(`target: ${targetHost(url)}`);
  const orgId = values.org?.trim().toLowerCase() ?? "";
  if (!UUID_PATTERN.test(orgId)) fail("usage: --org <organization uuid> --out <path.zip>");
  const outErr = exportOutError(
    values.out,
    fileURLToPath(new URL("..", import.meta.url)),
    !!values.out && existsSync(values.out),
  );
  if (outErr) fail(outErr);
  const out = values.out!;
  const guard = remoteGuardError(url, values.remote === true, "export from it");
  if (guard) fail(guard);
  const withoutSensitive = values["without-sensitive"] === true;

  const db = adminClient();
  const { data: org, error: orgError } = await db
    .from("organizations")
    .select("id, slug")
    .eq("id", orgId)
    .maybeSingle();
  if (orgError) fail(`reading organization: ${orgError.message}`);
  if (!org) fail(`organization ${orgId} not found`);
  console.log(`organization: ${org.slug} (${org.id})`);

  // --- Read every table -----------------------------------------------------------------
  const tables = new Map<string, Row[]>();
  const byOrg = { column: "organization_id", values: [orgId] };
  for (const spec of EXPORT_TABLES.filter((t) => t.scope === "org" || t.scope === "self")) {
    tables.set(
      spec.table,
      await selectAll(db, spec, spec.scope === "self" ? { column: "id", values: [orgId] } : byOrg),
    );
  }
  const memberships = tables.get("memberships") ?? [];
  const membershipIds = memberships.map((m) => String(m.id));
  const memberUserIds = [...new Set(memberships.map((m) => String(m.user_id)))];
  const notificationIds = (tables.get("org_notifications") ?? []).map((n) => String(n.id));
  for (const spec of EXPORT_TABLES) {
    if (spec.scope === "membership") {
      tables.set(
        spec.table,
        await selectAll(db, spec, { column: "membership_id", values: membershipIds }),
      );
    } else if (spec.scope === "notification") {
      tables.set(
        spec.table,
        await selectAll(db, spec, { column: "notification_id", values: notificationIds }),
      );
    } else if (spec.scope === "member_user") {
      tables.set(
        spec.table,
        await selectAll(db, spec, { column: "user_id", values: memberUserIds }),
      );
    }
  }

  // Member e-mails live in auth.users (Admin API).
  const emails = new Map<string, string | null>();
  for (const userId of memberUserIds) {
    const { data, error } = await db.auth.admin.getUserById(userId);
    if (error) fail(`reading user ${userId}: ${error.message}`);
    emails.set(userId, data.user?.email ?? null);
  }
  tables.set(
    "profiles",
    (tables.get("profiles") ?? []).map((p) => ({
      ...p,
      email: emails.get(String(p.user_id)) ?? null,
    })),
  );

  // --- Sensitive data ---------------------------------------------------------------------
  const sensitive = tables.get("employee_sensitive") ?? [];
  const drafts = tables.get("employee_drafts") ?? [];
  // B19: salary amounts (employee_compensations.amount) are envelopes too.
  const compensations = tables.get("employee_compensations") ?? [];
  const hasEnvelopes =
    compensations.some((c) => isEnvelope(c.amount)) ||
    sensitive.some((r) =>
      ENCRYPTED_SENSITIVE_FIELDS.some((f) => isEnvelope(r[SENSITIVE_COLUMN[f]])),
    ) ||
    drafts.some((d) => d.payload && draftHasEnvelopes(d.payload as Row));
  let sensitiveMode: "decrypted" | "excluded" | "none" = hasEnvelopes ? "decrypted" : "none";
  const decryptErrors: { table: string; id: string; column: string }[] = [];

  if (withoutSensitive) {
    sensitiveMode = sensitive.length > 0 || hasEnvelopes ? "excluded" : "none";
    for (const row of sensitive) {
      for (const f of ENCRYPTED_SENSITIVE_FIELDS) row[SENSITIVE_COLUMN[f]] = null;
    }
    for (const c of compensations) c.amount = null;
    for (const d of drafts) {
      const payload = { ...((d.payload as Row) ?? {}) };
      for (const k of ["docNumber", "cuil", "emergency"]) delete payload[k];
      d.payload = payload;
    }
  } else if (hasEnvelopes) {
    let wrappers: MasterWrappers;
    try {
      wrappers = await masterWrappersFrom(masterConfig());
    } catch {
      fail(
        "the organization has encrypted data and DATA_MASTER_KEY is missing or invalid for this " +
          "environment; export the right key in the shell, or pass --without-sensitive",
      );
    }
    let ring: OrgKeyring | null;
    try {
      ring = await getOrgKeyring(db, orgId, { wrappers });
    } catch {
      fail("cannot unwrap the organization's keys with this DATA_MASTER_KEY (wrong environment?)");
    }
    const keyFor = keyLookup(ring);
    for (const row of sensitive) {
      const employeeId = String(row.employee_id);
      const opened = await openSensitiveRow(orgId, employeeId, row, keyFor);
      for (const f of ENCRYPTED_SENSITIVE_FIELDS) {
        const v = opened.values[f];
        row[SENSITIVE_COLUMN[f]] =
          v === null ? null : f === "emergencyContacts" ? JSON.stringify(v) : v;
      }
      for (const column of opened.errors) {
        decryptErrors.push({ table: "employee_sensitive", id: employeeId, column });
      }
    }
    for (const d of drafts) {
      const payload = (d.payload as Row) ?? {};
      if (!draftHasEnvelopes(payload)) continue;
      const opened = await openDraft(orgId, String(d.id), payload, keyFor);
      for (const k of ["docNumber", "cuil", "emergency"]) {
        if (isEnvelope(payload[k]) && !(k in opened)) {
          decryptErrors.push({ table: "employee_drafts", id: String(d.id), column: k });
        }
      }
      d.payload = opened;
    }
    for (const c of compensations) {
      if (!isEnvelope(c.amount)) continue;
      try {
        c.amount = await openAmount(keyFor, orgId, String(c.id), c.amount);
      } catch {
        c.amount = null;
        decryptErrors.push({ table: "employee_compensations", id: String(c.id), column: "amount" });
      }
    }
  }

  // --- Write the ZIP ----------------------------------------------------------------------
  const fd = openSync(out, "wx", 0o600);
  const hash = createHash("sha256");
  let ok = false;
  try {
    const zip = new ZipWriter((chunk) => {
      writeSync(fd, chunk);
      hash.update(chunk);
    });
    const counts: Record<string, number> = {};
    for (const spec of EXPORT_TABLES) {
      const rows = tables.get(spec.table) ?? [];
      counts[spec.table] = rows.length;
      zip.add(`data/${spec.table}.csv`, rowsToCsv(rows, spec.omit ?? []));
    }

    const files = (tables.get("stored_files") ?? []) as {
      id: string;
      area: string;
      employee_id: string | null;
      object_path: string;
      original_name: string;
      sha256: string;
    }[];
    const missingFiles: string[] = [];
    const checksumMismatch: string[] = [];
    let filesWritten = 0;
    for (const file of files) {
      const { data, error } = await db.storage.from("org-files").download(file.object_path);
      if (error || !data) {
        missingFiles.push(file.id);
        continue;
      }
      const bytes = new Uint8Array(await data.arrayBuffer());
      if (createHash("sha256").update(bytes).digest("hex") !== file.sha256)
        checksumMismatch.push(file.id);
      zip.add(storedFileEntry(file), bytes);
      filesWritten++;
    }
    const orgRow = (tables.get("organizations") ?? [])[0];
    const logoPath = typeof orgRow?.logo_path === "string" ? orgRow.logo_path : null;
    let logo: string | null = null;
    if (logoPath) {
      const { data } = await db.storage.from("org-branding").download(logoPath);
      if (data) {
        logo = `files/branding/${logoPath.split("/").pop()}`;
        zip.add(logo, new Uint8Array(await data.arrayBuffer()));
      } else {
        missingFiles.push("logo");
      }
    }

    const manifest = {
      format: "huma-org-export/1",
      organization_id: orgId,
      slug: org.slug,
      generated_at: new Date().toISOString(),
      target: targetHost(url),
      tables: counts,
      files: {
        listed: files.length,
        written: filesWritten,
        missing: missingFiles,
        checksum_mismatch: checksumMismatch,
        logo,
      },
      sensitive: sensitiveMode,
      decrypt_errors: decryptErrors,
      omitted_columns: Object.fromEntries(
        EXPORT_TABLES.filter((t) => t.omit).map((t) => [t.table, t.omit]),
      ),
      notes: [
        "CSV: UTF-8, CRLF, every cell quoted; cells starting with = + - @ tab or CR are prefixed with an apostrophe.",
        "JSON columns (payload, params, metadata, emergency_contacts) are JSON text.",
        "Files: files/employees/<employee_id>/<file_id>-<name> and files/documents/<file_id>-<name>.",
      ],
    };
    zip.add("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
    zip.finish();
    ok = true;

    console.log(
      `tables: ${Object.values(counts).reduce((a, b) => a + b, 0)} rows in ${EXPORT_TABLES.length} CSVs`,
    );
    console.log(
      `files: ${filesWritten}/${files.length} written${missingFiles.length ? `, missing: ${missingFiles.join(", ")}` : ""}`,
    );
    if (checksumMismatch.length) console.log(`checksum mismatch: ${checksumMismatch.join(", ")}`);
    console.log(`sensitive: ${sensitiveMode}`);
    console.log(`zip: ${out} (${zip.size} bytes, sha256 ${hash.digest("hex")})`);
    if (decryptErrors.length || missingFiles.length || checksumMismatch.length) {
      console.error(
        `error: export incomplete (${decryptErrors.length} decrypt error(s), ${missingFiles.length} missing file(s), ` +
          `${checksumMismatch.length} checksum mismatch(es)); see manifest.json`,
      );
      process.exitCode = 2;
    }
  } finally {
    closeSync(fd);
    if (!ok) unlinkSync(out); // never leave a half-written archive behind
  }
}

main().catch((error: unknown) => {
  console.error("error:", error instanceof Error ? error.message : "unexpected failure");
  process.exit(1);
});
