/**
 * Value envelopes `v1.<dek_version>.<iv>.<ciphertext+tag>` (docs/B10-ENCRYPTION.md §2):
 * AES-256-GCM, 12-byte random IV, 16-byte tag, AAD that binds the value to its organization,
 * table, column and row.
 */
import { DecryptError } from "./errors";
import { buf, fromBase64, fromUtf8, toBase64Url, utf8 } from "./encoding";

/**
 * Regex of a v1 envelope. Byte-for-byte the pattern of the SQL checks in
 * supabase/migrations/*_encryption.sql (a test compares them).
 */
export const ENVELOPE_PATTERN_SOURCE = String.raw`^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$`;
export const ENVELOPE_PATTERN = new RegExp(ENVELOPE_PATTERN_SOURCE);

export const IV_BYTES = 12;

export function isEnvelope(value: unknown): value is string {
  return typeof value === "string" && ENVELOPE_PATTERN.test(value);
}

export type EnvelopeTable = "employee_sensitive" | "employee_drafts" | "employee_compensations";

/** `huma:v1:<organization_id>:<table>.<column>:<row_key>` (§2.2). */
export function valueAad(
  organizationId: string,
  table: EnvelopeTable,
  column: string,
  rowKey: string,
): string {
  return `huma:v1:${organizationId}:${table}.${column}:${rowKey}`;
}

/** Version of the DEK an envelope was sealed with; throws DecryptError("format") otherwise. */
export function envelopeVersion(envelope: string): number {
  if (!isEnvelope(envelope)) throw new DecryptError("format");
  return Number(envelope.split(".")[1]);
}

/**
 * Seals with an explicit IV. Only tests call this directly (fixed vectors); production code
 * goes through `seal`, which always draws a fresh random IV.
 * @internal
 */
export async function sealWithIv(
  key: CryptoKey,
  version: number,
  plaintext: string,
  aad: string,
  iv: Uint8Array,
): Promise<string> {
  if (!Number.isInteger(version) || version < 1 || version > 999_999_999) {
    throw new Error("invalid key version");
  }
  if (iv.length !== IV_BYTES) throw new Error("invalid iv");
  if (plaintext.length === 0) throw new Error("empty plaintext");
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: buf(iv), additionalData: buf(utf8.encode(aad)), tagLength: 128 },
    key,
    buf(utf8.encode(plaintext)),
  );
  return `v1.${version}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ct))}`;
}

export function seal(key: CryptoKey, version: number, plaintext: string, aad: string) {
  return sealWithIv(key, version, plaintext, aad, crypto.getRandomValues(new Uint8Array(IV_BYTES)));
}

/**
 * Opens an envelope. `keyFor(version)` returns the DEK of that version (active or retired) or
 * null when the org has no such version.
 */
export async function open(
  envelope: string,
  aad: string,
  keyFor: (version: number) => Promise<CryptoKey | null> | CryptoKey | null,
): Promise<string> {
  const version = envelopeVersion(envelope);
  const [, , ivPart, ctPart] = envelope.split(".");
  const key = await keyFor(version);
  if (!key) throw new DecryptError("version");
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: buf(fromBase64(ivPart)),
        additionalData: buf(utf8.encode(aad)),
        tagLength: 128,
      },
      key,
      buf(fromBase64(ctPart)),
    );
  } catch {
    throw new DecryptError("tag");
  }
  try {
    return fromUtf8.decode(plain);
  } catch {
    throw new DecryptError("format");
  }
}
