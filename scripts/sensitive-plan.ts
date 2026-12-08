/**
 * Pure planning helpers of the encryption maintenance scripts (docs/B10-ENCRYPTION.md §4.3, §7):
 * admin:encrypt-sensitive, admin:rotate-org-key and admin:rewrap-org-keys. They decide what to
 * write for a row; the scripts do the I/O. Never log values: only ids, column names and counts.
 */
import type { EmergencyContact } from "../src/lib/people/types";
import { documentHmac } from "../src/server/crypto/blind-index";
import { resealAmount } from "../src/server/crypto/compensation";
import { envelopeVersion, isEnvelope, open, seal, valueAad } from "../src/server/crypto/envelope";
import { masterWrappersFrom, type MasterWrappers } from "../src/server/crypto/keys";
import type { OrgKeyring } from "../src/server/crypto/org-keys";
import {
  ENCRYPTED_DRAFT_KEYS,
  ENCRYPTED_SENSITIVE_FIELDS,
  SENSITIVE_COLUMN,
  openDraft,
  openSensitiveRow,
  sealDraft,
  sealSensitive,
  type PlainSensitive,
} from "../src/server/crypto/sensitive";

/** Raw employee_sensitive row as read with the secret key. */
export type SensitiveRow = {
  employee_id: string;
  document_type: string | null;
  document_number: string | null;
  document_hmac: string | null;
  cuil: string | null;
  tax_id: string | null;
  bank_account: string | null;
  bank_alias: string | null;
  emergency_contacts: string | null;
};
export const SENSITIVE_SELECT =
  "employee_id, document_type, document_number, document_hmac, cuil, tax_id, bank_account, bank_alias, emergency_contacts";

export type DraftRow = { id: string; payload: Record<string, unknown> };

const ENCRYPTED_COLUMNS = ENCRYPTED_SENSITIVE_FIELDS.map((f) => SENSITIVE_COLUMN[f]);
type Column = (typeof ENCRYPTED_COLUMNS)[number];

/** Master key wrappers from the environment of the script (never the Worker's secrets). */
export function wrappersFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<MasterWrappers> {
  return masterWrappersFrom({
    key: env.DATA_MASTER_KEY,
    keyId: env.DATA_MASTER_KEY_ID,
    previousKey: env.DATA_MASTER_KEY_PREVIOUS,
    previousKeyId: env.DATA_MASTER_KEY_PREVIOUS_ID,
  });
}

// ---------------------------------------------------------------------------
// Encrypt legacy plaintext (§7)
// ---------------------------------------------------------------------------

/** A write for one row: compare-and-swap against `expected` (what was read). */
export type RowPlan = {
  employeeId: string;
  expected: Record<string, string | null>;
  values: Record<string, string>;
  /** Blind index the row will have (new or the stored one), for the collision check. */
  documentHmac: string | null;
};

export type PlanIssue = { id: string; column: string; reason: string };

/**
 * Lossless normalization of a legacy value. The new zod rules (check digits, lengths) are not
 * applied: a legacy value that fails them is still encrypted as is, never dropped, so the
 * control query can reach 0. Only the CUIL loses its hyphens (§1.3: stored normalized).
 */
function legacyPlain(column: Column, raw: string): PlainSensitive[keyof PlainSensitive] | Error {
  if (column === "emergency_contacts") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return new Error("unparseable_json");
    }
    if (!Array.isArray(parsed)) return new Error("not_an_array");
    if (parsed.length === 0) return new Error("empty_array");
    return parsed as EmergencyContact[];
  }
  if (raw.trim() === "") return new Error("empty_value");
  if (column === "cuil") return raw.replace(/-/g, "");
  return raw;
}

/** Plans the encryption of the legacy (non-envelope) values of one row. */
export async function planSensitiveRow(
  ring: OrgKeyring,
  row: SensitiveRow,
): Promise<{ plan: RowPlan | null; issues: PlanIssue[] }> {
  const issues: PlanIssue[] = [];
  const plain: PlainSensitive = {};
  const expected: Record<string, string | null> = {};
  for (const field of ENCRYPTED_SENSITIVE_FIELDS) {
    const column = SENSITIVE_COLUMN[field] as Column;
    const raw = row[column];
    if (raw === null || isEnvelope(raw)) continue;
    const value = legacyPlain(column, raw);
    if (value instanceof Error) {
      issues.push({ id: row.employee_id, column, reason: value.message });
      continue;
    }
    (plain as Record<string, unknown>)[field] = value;
    expected[column] = raw;
  }
  if (Object.keys(expected).length === 0) {
    return { plan: null, issues };
  }
  const sealed = await sealSensitive(ring, row.employee_id, plain, row.document_type);
  const values: Record<string, string> = {};
  for (const field of ENCRYPTED_SENSITIVE_FIELDS) {
    const v = sealed[field];
    if (typeof v === "string") values[SENSITIVE_COLUMN[field]] = v;
  }
  if (typeof sealed.documentHmac === "string") values.document_hmac = sealed.documentHmac;

  // Round trip before writing: what the app will read back is what was there.
  const opened = await openSensitiveRow(ring.organizationId, row.employee_id, values, (version) =>
    ring.dataKey(version),
  );
  for (const field of ENCRYPTED_SENSITIVE_FIELDS) {
    if (!(field in plain)) continue;
    const want = JSON.stringify((plain as Record<string, unknown>)[field]);
    if (JSON.stringify(opened.values[field]) !== want || opened.errors.length > 0) {
      throw new Error(`round_trip_failed ${row.employee_id} ${SENSITIVE_COLUMN[field]}`);
    }
  }
  return {
    plan: {
      employeeId: row.employee_id,
      expected,
      values,
      documentHmac: values.document_hmac ?? row.document_hmac,
    },
    issues,
  };
}

/** Employee ids grouped by a blind index shared by more than one row of the same org. */
export function documentCollisions(
  entries: { employeeId: string; documentHmac: string | null }[],
): string[][] {
  const byHmac = new Map<string, string[]>();
  for (const e of entries) {
    if (!e.documentHmac) continue;
    const list = byHmac.get(e.documentHmac) ?? [];
    list.push(e.employeeId);
    byHmac.set(e.documentHmac, list);
  }
  return [...byHmac.values()].filter((ids) => ids.length > 1).map((ids) => ids.sort());
}

export type DraftPlan = {
  draftId: string;
  expected: Record<string, unknown>;
  values: Record<string, string>;
};

/** Plans the encryption of the legacy encrypted-draft keys (docNumber, cuil, emergency). */
export async function planDraft(
  ring: OrgKeyring,
  draft: DraftRow,
): Promise<{ plan: DraftPlan | null; issues: PlanIssue[] }> {
  const issues: PlanIssue[] = [];
  const legacy: Record<string, unknown> = {};
  const expected: Record<string, unknown> = {};
  for (const key of ENCRYPTED_DRAFT_KEYS) {
    const raw = draft.payload[key];
    if (raw === undefined || raw === null || raw === "" || isEnvelope(raw)) continue;
    if (Array.isArray(raw) && raw.length === 0) continue;
    let value: unknown = raw;
    if (key === "emergency" && typeof raw === "string") {
      try {
        value = JSON.parse(raw);
      } catch {
        issues.push({ id: draft.id, column: key, reason: "unparseable_json" });
        continue;
      }
    }
    if (key === "emergency" && !Array.isArray(value)) {
      issues.push({ id: draft.id, column: key, reason: "not_an_array" });
      continue;
    }
    legacy[key] = value;
    expected[key] = raw;
  }
  if (Object.keys(legacy).length === 0) return { plan: null, issues };
  const sealed = await sealDraft(ring, legacy);
  const values: Record<string, string> = {};
  for (const key of Object.keys(legacy)) values[key] = sealed[key] as string;
  const opened = await openDraft(ring.organizationId, draft.id, values, (v) => ring.dataKey(v));
  for (const key of Object.keys(legacy)) {
    if (JSON.stringify(opened[key]) !== JSON.stringify(legacy[key])) {
      throw new Error(`round_trip_failed ${draft.id} ${key}`);
    }
  }
  return { plan: { draftId: draft.id, expected, values }, issues };
}

// ---------------------------------------------------------------------------
// Control query (§7): must be 0 after the script
// ---------------------------------------------------------------------------

/** Rows with a value that is not an envelope, or a document without its blind index. */
export function plaintextSensitiveRows(rows: SensitiveRow[]): string[] {
  return rows
    .filter(
      (r) =>
        ENCRYPTED_COLUMNS.some((c) => r[c] !== null && !isEnvelope(r[c])) ||
        (r.document_number === null) !== (r.document_hmac === null),
    )
    .map((r) => r.employee_id);
}

/** Drafts with a non-empty encrypted key that is not an envelope. */
export function plaintextDrafts(drafts: DraftRow[]): string[] {
  return drafts
    .filter((d) =>
      ENCRYPTED_DRAFT_KEYS.some((k) => {
        const v = d.payload[k];
        if (v === undefined || v === null || v === "") return false;
        if (Array.isArray(v) && v.length === 0) return false;
        return !isEnvelope(v);
      }),
    )
    .map((d) => d.id);
}

// ---------------------------------------------------------------------------
// DEK / IK rotation (§4.3)
// ---------------------------------------------------------------------------

/** Re-encrypts with the active DEK every envelope of an older version (legacy plaintext is skipped). */
export async function planDataRotation(
  ring: OrgKeyring,
  row: SensitiveRow,
): Promise<RowPlan | null> {
  const expected: Record<string, string | null> = {};
  const values: Record<string, string> = {};
  for (const column of ENCRYPTED_COLUMNS) {
    const raw = row[column];
    if (!isEnvelope(raw) || envelopeVersion(raw) === ring.data.version) continue;
    const aad = valueAad(ring.organizationId, "employee_sensitive", column, row.employee_id);
    const text = await open(raw, aad, (v) => ring.dataKey(v));
    values[column] = await seal(ring.data.key, ring.data.version, text, aad);
    expected[column] = raw;
  }
  if (Object.keys(values).length === 0) return null;
  if ("document_number" in values) {
    if (!row.document_hmac) throw new Error(`document_without_hmac ${row.employee_id}`);
    values.document_hmac = row.document_hmac; // same IK: the index does not change
  }
  return { employeeId: row.employee_id, expected, values, documentHmac: row.document_hmac };
}

export async function planDraftRotation(
  ring: OrgKeyring,
  draft: DraftRow,
): Promise<DraftPlan | null> {
  const expected: Record<string, unknown> = {};
  const values: Record<string, string> = {};
  for (const key of ENCRYPTED_DRAFT_KEYS) {
    const raw = draft.payload[key];
    if (!isEnvelope(raw) || envelopeVersion(raw) === ring.data.version) continue;
    const aad = valueAad(ring.organizationId, "employee_drafts", key, "draft");
    const text = await open(raw, aad, (v) => ring.dataKey(v));
    values[key] = await seal(ring.data.key, ring.data.version, text, aad);
    expected[key] = raw;
  }
  return Object.keys(values).length === 0 ? null : { draftId: draft.id, expected, values };
}

export type AmountPlan = { id: string; expected: string; amount: string };

/**
 * Salary amounts to re-seal with the active DEK. A row that cannot be opened (missing key,
 * wrong tag) is reported in `unreadable` instead of aborting the rotation: the caller skips it
 * and the retired key stays (delete_retired_org_key refuses it while the row uses it).
 */
export async function planCompensationRotation(
  ring: OrgKeyring,
  rows: { id: string; amount: string }[],
): Promise<{ plans: AmountPlan[]; unreadable: string[] }> {
  const plans: AmountPlan[] = [];
  const unreadable: string[] = [];
  for (const row of rows) {
    let next: string | null;
    try {
      next = await resealAmount(ring, ring.organizationId, row.id, row.amount);
    } catch {
      unreadable.push(row.id);
      continue;
    }
    if (next) plans.push({ id: row.id, expected: row.amount, amount: next });
  }
  return { plans, unreadable };
}

/**
 * Key versions named by amounts that cannot be opened. The rotation keeps those retired keys
 * (delete_retired_org_key would refuse them anyway) and deletes the rest.
 */
export function pinnedKeyVersions(
  rows: { id: string; amount: string }[],
  unreadable: string[],
): Set<number> {
  const ids = new Set(unreadable);
  const out = new Set<number>();
  for (const row of rows) {
    if (!ids.has(row.id)) continue;
    const version = Number(row.amount.split(".")[1]);
    if (Number.isInteger(version)) out.add(version);
  }
  return out;
}

/**
 * Recomputes the blind index with the active IK. The number is re-sealed too (same DEK
 * version, fresh IV) because the RPC writes document_number and document_hmac together.
 */
export async function planReindex(ring: OrgKeyring, row: SensitiveRow): Promise<RowPlan | null> {
  const raw = row.document_number;
  if (!isEnvelope(raw)) return null;
  const aad = valueAad(
    ring.organizationId,
    "employee_sensitive",
    "document_number",
    row.employee_id,
  );
  const number = await open(raw, aad, (v) => ring.dataKey(v));
  const hmac = await documentHmac(ring.index.key, row.document_type ?? "", number);
  if (hmac === row.document_hmac) return null;
  return {
    employeeId: row.employee_id,
    expected: { document_number: raw },
    values: {
      document_number: await seal(ring.data.key, ring.data.version, number, aad),
      document_hmac: hmac,
    },
    documentHmac: hmac,
  };
}
