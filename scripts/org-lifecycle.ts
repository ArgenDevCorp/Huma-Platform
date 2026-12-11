/**
 * Pure helpers of `admin:export-org` and `admin:delete-org` (B10 part B, task B4): which
 * tables are exported and how, CSV encoding, safe ZIP entry names, a minimal streaming ZIP
 * writer (deflate, UTF-8 names, no zip64) and the safety checks. Unit tested in
 * org-lifecycle.test.ts.
 */
import { deflateRawSync } from "node:zlib";
import { isAbsolute, relative, resolve } from "node:path";
import { toCsv } from "../src/lib/csv";

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/**
 * How rows of a table are selected for one organization:
 * - `org`: `organization_id = <org>`;
 * - `self`: the organizations row (`id = <org>`);
 * - `membership`: `membership_id in (<memberships of the org>)`;
 * - `notification`: `notification_id in (<org_notifications of the org>)`;
 * - `member_user`: `user_id in (<users with a membership in the org>)`.
 */
export type ExportScope = "org" | "self" | "membership" | "notification" | "member_user";

export type ExportTable = {
  table: string;
  scope: ExportScope;
  /** Columns never exported (token hashes, nonces, blind index). */
  omit?: readonly string[];
  /** Stable order for the CSV (and the pagination). */
  orderBy: readonly string[];
  /**
   * Closed to service_role (mail tables): read through public.org_export_email_rows, which
   * applies its own order.
   */
  viaRpc?: true;
};

export const EXPORT_TABLES: readonly ExportTable[] = [
  { table: "recruiting_jobs", scope: "org", orderBy: ["id"] },
  { table: "recruiting_job_postings", scope: "org", orderBy: ["id"] },
  { table: "recruiting_stages", scope: "org", orderBy: ["job_id", "id"] },
  { table: "recruiting_job_team", scope: "org", orderBy: ["job_id", "user_id"] },
  { table: "recruiting_candidates", scope: "org", orderBy: ["id"] },
  { table: "recruiting_applications", scope: "org", orderBy: ["id"] },
  { table: "recruiting_application_history", scope: "org", orderBy: ["id"] },
  { table: "recruiting_application_notes", scope: "org", orderBy: ["id"] },
  { table: "recruiting_interviews", scope: "org", orderBy: ["id"] },
  { table: "recruiting_interview_evaluations", scope: "org", orderBy: ["interview_id"] },
  { table: "recruiting_rejection_reasons", scope: "org", orderBy: ["position", "code"] },
  { table: "organizations", scope: "self", orderBy: ["id"] },
  { table: "memberships", scope: "org", orderBy: ["id"] },
  { table: "module_permissions", scope: "membership", orderBy: ["membership_id", "module"] },
  { table: "profiles", scope: "member_user", orderBy: ["user_id"] },
  {
    table: "invitations",
    scope: "org",
    omit: ["token_hash", "token_nonce"],
    orderBy: ["id"],
  },
  { table: "departments", scope: "org", orderBy: ["id"] },
  { table: "locations", scope: "org", orderBy: ["id"] },
  { table: "employees", scope: "org", orderBy: ["id"] },
  { table: "employee_personal", scope: "org", orderBy: ["employee_id"] },
  // Decrypted by the script (docs/B10-ENCRYPTION.md §9); the blind index is never exported.
  { table: "employee_sensitive", scope: "org", omit: ["document_hmac"], orderBy: ["employee_id"] },
  { table: "employee_drafts", scope: "org", orderBy: ["id"] },
  { table: "employee_checklists", scope: "org", orderBy: ["employee_id", "kind"] },
  // PL-07: company onboarding / offboarding checklist templates.
  { table: "checklist_templates", scope: "org", orderBy: ["kind"] },
  { table: "employment_lifecycle_events", scope: "org", orderBy: ["id"] },
  { table: "employee_job_history", scope: "org", orderBy: ["seq"] },
  { table: "employee_compensations", scope: "org", orderBy: ["id"] },
  { table: "exit_details", scope: "org", orderBy: ["id"] },
  { table: "employee_folders", scope: "org", orderBy: ["id"] },
  { table: "stored_files", scope: "org", orderBy: ["id"] },
  { table: "employee_files", scope: "org", orderBy: ["id"] },
  { table: "documents", scope: "org", orderBy: ["id"] },
  { table: "document_recipients", scope: "org", orderBy: ["id"] },
  { table: "signature_events", scope: "org", orderBy: ["id"] },
  { table: "signature_consents", scope: "org", orderBy: ["recipient_id"] },
  { table: "document_batches", scope: "org", orderBy: ["id"] },
  { table: "payslip_settings", scope: "org", orderBy: ["organization_id"] },
  { table: "payslip_batches", scope: "org", orderBy: ["id"] },
  { table: "payslip_batch_items", scope: "org", orderBy: ["id"] },
  {
    table: "preboarding_links",
    scope: "org",
    omit: ["token_hash", "token_nonce"],
    orderBy: ["id"],
  },
  { table: "preboarding_submissions", scope: "org", orderBy: ["id"] },
  { table: "org_notifications", scope: "org", orderBy: ["id"] },
  {
    table: "org_notification_states",
    scope: "notification",
    orderBy: ["notification_id", "user_id"],
  },
  { table: "email_templates", scope: "org", orderBy: ["id"], viaRpc: true },
  { table: "email_automations", scope: "org", orderBy: ["type"], viaRpc: true },
  { table: "email_member_subscriptions", scope: "org", orderBy: ["user_id", "type"], viaRpc: true },
  {
    table: "email_outbox",
    scope: "org",
    omit: ["idempotency_key"],
    orderBy: ["id"],
    viaRpc: true,
  },
  { table: "email_events", scope: "org", orderBy: ["id"], viaRpc: true },
  // B5: anonymous survey data of the organization (responses carry no person link).
  { table: "survey_templates", scope: "org", orderBy: ["id"] },
  { table: "survey_campaigns", scope: "org", orderBy: ["id"] },
  { table: "survey_responses", scope: "org", orderBy: ["id"] },
  { table: "survey_settings", scope: "org", orderBy: ["organization_id"] },
  { table: "analytics_goals", scope: "org", orderBy: ["organization_id"] },
  { table: "company_events", scope: "org", orderBy: ["id"] },
  // B13 part D: absences (notes included: the export is the organization's own data).
  { table: "absence_types", scope: "org", orderBy: ["id"] },
  { table: "absences", scope: "org", orderBy: ["id"] },
  { table: "absence_balance_adjustments", scope: "org", orderBy: ["id"] },
  // B14 part B: absence requests, their approval steps and delegations.
  { table: "absence_request_settings", scope: "org", orderBy: ["organization_id"] },
  { table: "absence_requests", scope: "org", orderBy: ["id"] },
  { table: "absence_request_assignments", scope: "org", orderBy: ["id"] },
  { table: "absence_approval_delegations", scope: "org", orderBy: ["id"] },
  // B13 part B: onboarding buddies and the company buddy kit.
  { table: "onboarding_buddies", scope: "org", orderBy: ["id"] },
  { table: "onboarding_buddy_kits", scope: "org", orderBy: ["organization_id"] },
  { table: "onboarding_buddy_kit_files", scope: "org", orderBy: ["file_id"] },
  // B13 part C: leader alert settings and the log of sent alerts.
  { table: "leader_alert_settings", scope: "org", orderBy: ["milestone"] },
  { table: "leader_alert_log", scope: "org", orderBy: ["id"] },
  // B17: holidays (company settings, own days, exceptions) and labor agreements.
  { table: "org_time_off_settings", scope: "org", orderBy: ["organization_id"] },
  { table: "org_holidays", scope: "org", orderBy: ["id"] },
  { table: "org_holiday_overrides", scope: "org", orderBy: ["holiday_id"] },
  { table: "labor_agreements", scope: "org", orderBy: ["id"] },
  { table: "labor_agreement_days", scope: "org", orderBy: ["id"] },
  { table: "employee_labor_agreements", scope: "org", orderBy: ["id"] },
  { table: "labor_agreement_defaults", scope: "org", orderBy: ["id"] },
  // B18: team coverage rules and key dates.
  { table: "coverage_rules", scope: "org", orderBy: ["id"] },
  { table: "coverage_blackouts", scope: "org", orderBy: ["id"] },
  {
    table: "coverage_blackout_departments",
    scope: "org",
    orderBy: ["blackout_id", "department_id"],
  },
  // B14 part A: employee portal accounts and invitations (tokens never exported).
  { table: "employee_accounts", scope: "org", orderBy: ["id"] },
  {
    table: "portal_invitations",
    scope: "org",
    omit: ["token_hash", "token_nonce"],
    orderBy: ["id"],
  },
  // B16: document templates, company blocks, generated documents and generation jobs.
  { table: "template_blocks", scope: "org", orderBy: ["id"] },
  { table: "document_templates", scope: "org", orderBy: ["id"] },
  { table: "document_template_versions", scope: "org", orderBy: ["id"] },
  { table: "document_template_contents", scope: "org", orderBy: ["version_id", "locale"] },
  { table: "document_generation_jobs", scope: "org", orderBy: ["id"] },
  { table: "document_generation_items", scope: "org", orderBy: ["id"] },
  { table: "email_template_versions", scope: "org", orderBy: ["id"] },
  { table: "generated_documents", scope: "org", orderBy: ["id"] },
  // B20: onboarding pulses (identified answers are the company's data: access and portability),
  // the attention signal, escalations and digest subscriptions. Tokens never exported.
  { table: "onboarding_pulse_settings", scope: "org", orderBy: ["organization_id"] },
  {
    table: "onboarding_pulse_invitations",
    scope: "org",
    omit: ["token_hash", "token_nonce"],
    orderBy: ["id"],
  },
  { table: "onboarding_pulse_responses", scope: "org", orderBy: ["id"] },
  { table: "onboarding_risk_state", scope: "org", orderBy: ["employee_id"] },
  { table: "onboarding_risk_events", scope: "org", orderBy: ["id"] },
  { table: "onboarding_escalations", scope: "org", orderBy: ["id"] },
  { table: "onboarding_digest_subscriptions", scope: "org", orderBy: ["user_id"] },
  // Portal: directory settings, each person's directory contact and opt-ins, company news.
  { table: "portal_directory_settings", scope: "org", orderBy: ["organization_id"] },
  { table: "employee_directory_profiles", scope: "org", orderBy: ["employee_id"] },
  { table: "company_posts", scope: "org", orderBy: ["id"] },
  { table: "company_links", scope: "org", orderBy: ["position"] },
  // B21 part C: per-organization SSO connections (identifiers only, no secrets).
  { table: "org_sso_connections", scope: "org", orderBy: ["id"] },
  { table: "audit_log", scope: "org", orderBy: ["id"] },
];

/** Public tables that are deliberately not exported, with the reason. */
export const EXCLUDED_TABLES: Readonly<Record<string, string>> = {
  user_sso_identities: "technical link with the IdP (B21); rebuilt on the first SSO sign-in",
  auth_session_sso: "ephemeral SSO session registry (B21), purged within 30 days",
  org_keys: "wrapped encryption keys: never leave the platform (the export is decrypted)",
  email_suppressions: "global bounce/complaint list, not per organization",
  public_leads: "marketing contact form, not organization data",
  signature_links: "signing link hashes and code nonces: credentials, never exported",
  onboarding_buddy_links: "buddy kit link hashes and nonces: credentials, never exported",
  holidays: "global reference catalog (B17), identical for every organization",
  holiday_regions: "global reference catalog (B17), identical for every organization",
  absence_action_links: "approval link hashes and nonces: credentials, never exported",
  survey_invitations: "links people with survey campaigns; tokens are never exported",
};

/** Bucket of each storage area; every object lives under `<organization_id>/`. */
export const ORG_BUCKETS = ["org-files", "org-branding"] as const;

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Cell value: objects and arrays as JSON, everything else as text (neutralized by toCsv). */
function cellValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

/** Columns of the rows (first-seen order) without the omitted ones. */
export function csvColumns(rows: readonly Record<string, unknown>[], omit: readonly string[] = []) {
  const columns: string[] = [];
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!columns.includes(key) && !omit.includes(key)) columns.push(key);
    }
  }
  return columns;
}

/** CSV with a header row; every cell goes through src/lib/csv.ts (formula neutralization). */
export function rowsToCsv(
  rows: readonly Record<string, unknown>[],
  omit: readonly string[] = [],
  columns: readonly string[] = csvColumns(rows, omit),
): string {
  const body = rows.map((row) => columns.map((c) => cellValue(row[c])));
  return `${toCsv([columns, ...body])}\r\n`;
}

// ---------------------------------------------------------------------------
// ZIP entry names
// ---------------------------------------------------------------------------

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * A file name that is safe in any unzip tool: no separators, no `..`, no control or Windows
 * reserved characters, no reserved device names, at most 100 characters (extension kept).
 */
export function safeFileName(name: string): string {
  let out = name
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex -- control characters are what gets stripped
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .trim();
  const dot = out.lastIndexOf(".");
  const base = dot > 0 ? out.slice(0, dot) : out;
  const ext = dot > 0 ? out.slice(dot) : "";
  if (WINDOWS_RESERVED.test(base)) out = `_${out}`;
  if (out.length > 100) out = base.slice(0, Math.max(1, 100 - ext.length)) + ext.slice(0, 20);
  return out || "file";
}

/** Path inside the ZIP of a stored file; the id prefix keeps names unique. */
export function storedFileEntry(file: {
  id: string;
  area: string;
  employee_id: string | null;
  original_name: string;
}): string {
  const name = `${file.id}-${safeFileName(file.original_name)}`;
  if (file.area === "employees" && file.employee_id) {
    return `files/employees/${file.employee_id}/${name}`;
  }
  return file.area === "payslips" ? `files/payslips/${name}` : `files/documents/${name}`;
}

// ---------------------------------------------------------------------------
// ZIP writer (store/deflate, UTF-8 names, no zip64)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export const ZIP_MAX_BYTES = 0xffffffff;
export const ZIP_MAX_ENTRIES = 0xffff;

export class ZipLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipLimitError";
  }
}

type CentralEntry = {
  name: Buffer;
  crc: number;
  method: number;
  compressed: number;
  size: number;
  offset: number;
  dosTime: number;
  dosDate: number;
};

function dosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  return {
    dosTime: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    dosDate: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}

/**
 * Streaming ZIP writer: each entry is written as soon as it is added (only the central
 * directory stays in memory). Fails with ZipLimitError instead of writing a corrupt archive
 * past 4 GiB or 65,535 entries (no zip64).
 */
export class ZipWriter {
  private entries: CentralEntry[] = [];
  private names = new Set<string>();
  private offset = 0;
  private readonly stamp: { dosTime: number; dosDate: number };

  constructor(
    private readonly sink: (chunk: Uint8Array) => void,
    date = new Date(),
  ) {
    this.stamp = dosDateTime(date);
  }

  get size(): number {
    return this.offset;
  }

  private write(chunk: Uint8Array) {
    this.sink(chunk);
    this.offset += chunk.length;
  }

  add(path: string, content: Uint8Array | string): void {
    if (this.names.has(path)) throw new Error(`duplicate zip entry: ${path}`);
    if (path.startsWith("/") || path.split("/").includes("..")) {
      throw new Error(`unsafe zip entry: ${path}`);
    }
    if (this.entries.length + 1 > ZIP_MAX_ENTRIES) {
      throw new ZipLimitError("too many entries for a zip without zip64");
    }
    const data = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    const deflated = deflateRawSync(data);
    const method = deflated.length < data.length ? 8 : 0;
    const body = method === 8 ? deflated : data;
    const name = Buffer.from(path, "utf8");
    const crc = crc32(data);
    if (this.offset + 30 + name.length + body.length > ZIP_MAX_BYTES - 1_000_000) {
      throw new ZipLimitError("archive would exceed 4 GiB (no zip64)");
    }
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // version needed
    header.writeUInt16LE(0x0800, 6); // UTF-8 names
    header.writeUInt16LE(method, 8);
    header.writeUInt16LE(this.stamp.dosTime, 10);
    header.writeUInt16LE(this.stamp.dosDate, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    header.writeUInt16LE(0, 28);
    const offset = this.offset;
    this.write(header);
    this.write(name);
    this.write(body);
    this.names.add(path);
    this.entries.push({
      name,
      crc,
      method,
      compressed: body.length,
      size: data.length,
      offset,
      ...this.stamp,
    });
  }

  /** Writes the central directory; the writer cannot be used afterwards. */
  finish(): void {
    const start = this.offset;
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(0x0314, 4); // made by: unix, 2.0
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(0x0800, 8);
      h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(e.dosTime, 12);
      h.writeUInt16LE(e.dosDate, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.compressed, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.name.length, 28);
      h.writeUInt32LE((0o100600 << 16) >>> 0, 38); // -rw-------
      h.writeUInt32LE(e.offset, 42);
      this.write(h);
      this.write(e.name);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(this.offset - start, 12);
    end.writeUInt32LE(start, 16);
    this.write(end);
  }
}

// ---------------------------------------------------------------------------
// Safety checks
// ---------------------------------------------------------------------------

/**
 * The export holds decrypted personal data: `--out` must be a new `.zip` outside the
 * repository (never committed by accident). Returns an error message or null.
 */
export function exportOutError(out: string | undefined, repoRoot: string, exists: boolean) {
  if (!out) return "--out <path.zip> is required (outside the repository)";
  if (!out.toLowerCase().endsWith(".zip")) return "--out must end with .zip";
  const abs = resolve(out);
  const rel = relative(resolve(repoRoot), abs);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
    return "--out must be outside the repository (the export holds decrypted personal data)";
  }
  if (exists) return `${out} already exists; choose a new file`;
  return null;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const OPERATOR_PATTERN = /^[A-Za-z0-9._-]{1,40}$/;
export const REASON_PATTERN = /^[a-z0-9_]{1,40}$/;

export type DeleteConfirmInput = {
  org: { id: string; slug: string; name: string };
  confirmSlug?: string;
  confirmName?: string;
  operator?: string;
  reason: string;
};

/**
 * Double confirmation of a real delete: `--confirm-slug` and `--confirm-name` must match the
 * organization exactly (on top of `--org <id>`). Returns an error message or null.
 */
export function deleteConfirmError(input: DeleteConfirmInput): string | null {
  if (input.confirmSlug !== input.org.slug) {
    return "--confirm-slug does not match the organization's slug (run --dry-run to see it)";
  }
  if (input.confirmName !== input.org.name) {
    return "--confirm-name does not match the organization's name exactly (run --dry-run to see it)";
  }
  if (!input.operator || !OPERATOR_PATTERN.test(input.operator)) {
    return "--operator <label> is required: letters, digits, . _ - (no e-mail)";
  }
  if (!REASON_PATTERN.test(input.reason)) return "--reason must be a short code like contract_end";
  return null;
}

/**
 * Users to delete with the organization (opt-in): members of this org, or users whose only
 * link was a portal account of this org (B14, decision 5), with no membership in any other
 * organization and no live portal account in another one.
 */
export function orphanUsers(
  orgUsers: readonly string[],
  memberships: readonly { user_id: string; organization_id: string }[],
  organizationId: string,
  accounts: readonly {
    user_id: string;
    organization_id: string;
    revoked_at: string | null;
  }[] = [],
): string[] {
  const elsewhere = new Set([
    ...memberships.filter((m) => m.organization_id !== organizationId).map((m) => m.user_id),
    ...accounts
      .filter((a) => a.organization_id !== organizationId && a.revoked_at === null)
      .map((a) => a.user_id),
  ]);
  return [...new Set(orgUsers)].filter((u) => !elsewhere.has(u)).sort();
}
