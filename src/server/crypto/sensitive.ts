/**
 * Sensitive data ↔ envelopes (docs/B10-ENCRYPTION.md §1, §5). Pure over a keyring, so the same
 * code serves the people service, preboarding and the B3/B4 scripts.
 */
import type { EmergencyContact } from "@/lib/people/types";
import { documentHmac } from "./blind-index";
import { DecryptError, EncryptionUnavailableError } from "./errors";
import { isEnvelope, open, seal, valueAad } from "./envelope";
import type { OrgKeyring } from "./org-keys";

/** Encrypted columns of employee_sensitive (camelCase keys of the RPC patches). */
export const ENCRYPTED_SENSITIVE_FIELDS = [
  "documentNumber",
  "cuil",
  "taxId",
  "bankAccount",
  "bankAlias",
  "emergencyContacts",
] as const;
export type EncryptedSensitiveField = (typeof ENCRYPTED_SENSITIVE_FIELDS)[number];

export const SENSITIVE_COLUMN: Record<EncryptedSensitiveField, string> = {
  documentNumber: "document_number",
  cuil: "cuil",
  taxId: "tax_id",
  bankAccount: "bank_account",
  bankAlias: "bank_alias",
  emergencyContacts: "emergency_contacts",
};

/** Plain values as the app handles them (validated and normalized by zod first). */
export type PlainSensitive = {
  documentNumber?: string | null;
  cuil?: string | null;
  taxId?: string | null;
  bankAccount?: string | null;
  bankAlias?: string | null;
  emergencyContacts?: EmergencyContact[] | null;
};

/** What the RPCs receive for the encrypted fields: envelopes or null, plus the blind index. */
export type SealedSensitive = Partial<Record<EncryptedSensitiveField, string | null>> & {
  documentHmac?: string | null;
};

const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

function plaintextOf(field: EncryptedSensitiveField, value: unknown): string | null {
  if (isEmpty(value)) return null;
  return field === "emergencyContacts" ? JSON.stringify(value) : String(value);
}

/**
 * Seals the encrypted fields present in `plain` (absent keys stay absent, empty values become
 * null) for one employee. `documentType` is the type the row will have after the write: when
 * the document number is present, `documentHmac` is computed with it.
 */
export async function sealSensitive(
  ring: OrgKeyring,
  employeeId: string,
  plain: PlainSensitive,
  documentType: string | null | undefined,
): Promise<SealedSensitive> {
  const out: SealedSensitive = {};
  for (const field of ENCRYPTED_SENSITIVE_FIELDS) {
    if (!(field in plain)) continue;
    const text = plaintextOf(field, plain[field]);
    out[field] =
      text === null
        ? null
        : await seal(
            ring.data.key,
            ring.data.version,
            text,
            valueAad(
              ring.organizationId,
              "employee_sensitive",
              SENSITIVE_COLUMN[field],
              employeeId,
            ),
          );
  }
  if ("documentNumber" in out) {
    const number = plain.documentNumber;
    out.documentHmac =
      typeof number === "string" && number !== ""
        ? await documentHmac(ring.index.key, documentType ?? "", number)
        : null;
  }
  assertSealed(out);
  return out;
}

/**
 * Last line of defence: an encrypted field sent to an RPC is null or an envelope, never a
 * plain value (phase 1 checks in the database still accept the old formats).
 */
export function assertSealed(patch: Record<string, unknown>): void {
  for (const field of ENCRYPTED_SENSITIVE_FIELDS) {
    if (field in patch && patch[field] !== null && !isEnvelope(patch[field])) {
      throw new Error("plaintext_sensitive_value");
    }
  }
}

export type OpenedSensitive = {
  values: Required<PlainSensitive>;
  /** Columns that could not be decrypted (shown as null; never breaks the record). */
  errors: string[];
};

/** Reads a DEK, reloading the keyring once when the cached one does not know the version. */
export type KeyLookup = (version: number) => Promise<CryptoKey | null>;

export function keyLookup(ring: OrgKeyring | null, reload?: () => Promise<OrgKeyring | null>) {
  let current = ring;
  let reloaded = false;
  return async (version: number): Promise<CryptoKey | null> => {
    const key = current ? await current.dataKey(version) : null;
    if (key || reloaded || !reload) return key;
    reloaded = true;
    current = await reload();
    return current ? current.dataKey(version) : null;
  };
}

/**
 * Opens a raw employee_sensitive row (snake_case columns). Values that are not envelopes are
 * legacy plaintext (between phase 1 and phase 2 of §7) and pass through. Without keys and
 * with envelopes, those fields fail like any other undecryptable value.
 */
export async function openSensitiveRow(
  organizationId: string,
  employeeId: string,
  row: Record<string, unknown>,
  keyFor: KeyLookup,
): Promise<OpenedSensitive> {
  const values: Required<PlainSensitive> = {
    documentNumber: null,
    cuil: null,
    taxId: null,
    bankAccount: null,
    bankAlias: null,
    emergencyContacts: null,
  };
  const errors: string[] = [];
  for (const field of ENCRYPTED_SENSITIVE_FIELDS) {
    const column = SENSITIVE_COLUMN[field];
    const raw = row[column];
    if (raw === null || raw === undefined) continue;
    let text: string;
    if (isEnvelope(raw)) {
      try {
        text = await open(
          raw,
          valueAad(organizationId, "employee_sensitive", column, employeeId),
          keyFor,
        );
      } catch (error) {
        if (error instanceof EncryptionUnavailableError) throw error;
        console.error("sensitive_decrypt_failed", { employeeId, column });
        errors.push(column);
        continue;
      }
    } else if (field === "emergencyContacts" && Array.isArray(raw)) {
      text = JSON.stringify(raw);
    } else {
      // Legacy plaintext (phase 1 only).
      text = String(raw);
    }
    if (field === "emergencyContacts") {
      try {
        const parsed: unknown = JSON.parse(text);
        values.emergencyContacts = Array.isArray(parsed) ? (parsed as EmergencyContact[]) : [];
      } catch {
        console.error("sensitive_decrypt_failed", { employeeId, column });
        errors.push(column);
      }
    } else {
      values[field] = text;
    }
  }
  return { values, errors };
}

// ---------------------------------------------------------------------------
// Drafts (§1.2): docNumber, cuil and emergency are envelopes inside the payload
// ---------------------------------------------------------------------------

export const ENCRYPTED_DRAFT_KEYS = ["docNumber", "cuil", "emergency"] as const;

const draftAad = (organizationId: string, key: string) =>
  valueAad(organizationId, "employee_drafts", key, "draft");

/** True when the payload carries a non-empty value in an encrypted draft key. */
export function draftHasSensitive(payload: Record<string, unknown>): boolean {
  return ENCRYPTED_DRAFT_KEYS.some((k) => !isEmpty(payload[k]));
}

/** Seals the encrypted draft keys (empty values are dropped). */
export async function sealDraft<T extends Record<string, unknown>>(
  ring: OrgKeyring,
  payload: T,
): Promise<T> {
  const out: Record<string, unknown> = { ...payload };
  for (const key of ENCRYPTED_DRAFT_KEYS) {
    const value = out[key];
    if (isEmpty(value)) {
      delete out[key];
      continue;
    }
    // Always sealed, even if it looks like an envelope: drafts never hold client-made envelopes.
    const text = key === "emergency" ? JSON.stringify(value) : String(value);
    out[key] = await seal(
      ring.data.key,
      ring.data.version,
      text,
      draftAad(ring.organizationId, key),
    );
  }
  return out as T;
}

/** Opens the encrypted draft keys; undecryptable ones are dropped (logged without values). */
export async function openDraft<T extends Record<string, unknown>>(
  organizationId: string,
  draftId: string,
  payload: T,
  keyFor: KeyLookup,
): Promise<T> {
  const out: Record<string, unknown> = { ...payload };
  for (const key of ENCRYPTED_DRAFT_KEYS) {
    const value = out[key];
    if (!isEnvelope(value)) continue; // absent or legacy plaintext (phase 1)
    try {
      const text = await open(value, draftAad(organizationId, key), keyFor);
      out[key] = key === "emergency" ? (JSON.parse(text) as unknown) : text;
    } catch (error) {
      if (error instanceof EncryptionUnavailableError) throw error;
      if (!(error instanceof DecryptError) && !(error instanceof SyntaxError)) throw error;
      console.error("sensitive_decrypt_failed", { draftId, column: key });
      delete out[key];
    }
  }
  return out as T;
}

/** True when any encrypted draft key holds an envelope (decrypting needs the keys). */
export function draftHasEnvelopes(payload: Record<string, unknown>): boolean {
  return ENCRYPTED_DRAFT_KEYS.some((k) => isEnvelope(payload[k]));
}
