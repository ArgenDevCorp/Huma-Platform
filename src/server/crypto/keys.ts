/**
 * Key hierarchy (docs/B10-ENCRYPTION.md §4): a master key (KEK, Worker secret) wraps one data
 * key (DEK) and one index key (IK) per organization. Unwrapped keys are non-extractable
 * CryptoKeys; raw bytes only exist briefly inside wrap/unwrap and in the rotation helpers.
 */
import { EncryptionUnavailableError } from "./errors";
import { buf, fromBase64, toBase64Url, utf8 } from "./encoding";
import { IV_BYTES } from "./envelope";

export type KeyPurpose = "data" | "index";

export const KEY_BYTES = 32;
export const WRAPPED_KEY_PATTERN = /^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{64}$/;
export const KEK_ID_PATTERN = /^[a-z0-9-]{1,32}$/;
export const DEFAULT_KEK_ID = "k1";

/** AAD of a wrapped org key: `huma:key:v1:<organization_id>:<purpose>:<version>`. */
export function keyAad(organizationId: string, purpose: KeyPurpose, version: number): string {
  return `huma:key:v1:${organizationId}:${purpose}:${version}`;
}

/**
 * Wraps and unwraps org keys. Today only `secretKeyWrapper` (KEK from a Worker secret); a KMS
 * adds another implementation with id `kms:<id>` (§4.4). `unwrap` needs the purpose because the
 * DEK is imported for AES-GCM and the IK for HMAC.
 */
export interface KeyWrapper {
  /** Value stored in org_keys.kek_id. */
  id: string;
  wrap(raw: Uint8Array, aad: string): Promise<string>;
  unwrap(wrapped: string, aad: string, purpose: KeyPurpose): Promise<CryptoKey>;
  /** Raw bytes, only for the re-wrap/rotation scripts. Callers must not keep them. */
  unwrapRaw(wrapped: string, aad: string): Promise<Uint8Array>;
}

/** Imports raw org key bytes as a non-extractable key for its purpose. */
export function importOrgKey(raw: Uint8Array, purpose: KeyPurpose): Promise<CryptoKey> {
  if (raw.length !== KEY_BYTES) throw new Error("invalid key length");
  return purpose === "data"
    ? crypto.subtle.importKey("raw", buf(raw), { name: "AES-GCM" }, false, ["encrypt", "decrypt"])
    : crypto.subtle.importKey("raw", buf(raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

/** Parses a master key secret: base64/base64url of exactly 32 bytes, else undefined. */
export function parseMasterKey(raw: string | undefined): Uint8Array | undefined {
  if (!raw) return undefined;
  try {
    const bytes = fromBase64(raw.trim());
    return bytes.length === KEY_BYTES ? bytes : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Wrapper over a KEK held in memory. `wrapped_key` = `<iv>.<ciphertext+tag>` (base64url),
 * AES-256-GCM with the key AAD (§4.2).
 */
export async function secretKeyWrapper(kek: Uint8Array, id: string): Promise<KeyWrapper> {
  if (kek.length !== KEY_BYTES) throw new EncryptionUnavailableError();
  if (!KEK_ID_PATTERN.test(id)) throw new EncryptionUnavailableError();
  const key = await crypto.subtle.importKey("raw", buf(kek), { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
  const unwrapRaw = async (wrapped: string, aad: string): Promise<Uint8Array> => {
    if (!WRAPPED_KEY_PATTERN.test(wrapped)) throw new EncryptionUnavailableError();
    const [ivPart, ctPart] = wrapped.split(".");
    try {
      const raw = new Uint8Array(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: buf(fromBase64(ivPart)), additionalData: buf(utf8.encode(aad)) },
          key,
          buf(fromBase64(ctPart)),
        ),
      );
      if (raw.length !== KEY_BYTES) throw new Error("length");
      return raw;
    } catch {
      // Wrong KEK, wrong AAD or a tampered row: the keys are unusable, never "missing".
      throw new EncryptionUnavailableError();
    }
  };
  return {
    id,
    async wrap(raw, aad) {
      if (raw.length !== KEY_BYTES) throw new Error("invalid key length");
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const ct = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: buf(iv), additionalData: buf(utf8.encode(aad)) },
        key,
        buf(raw),
      );
      return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ct))}`;
    },
    unwrapRaw,
    async unwrap(wrapped, aad, purpose) {
      const raw = await unwrapRaw(wrapped, aad);
      try {
        return await importOrgKey(raw, purpose);
      } finally {
        raw.fill(0);
      }
    },
  };
}

export type MasterKeyConfig = {
  key?: string;
  keyId?: string;
  previousKey?: string;
  previousKeyId?: string;
};

export type MasterWrappers = {
  /** Wraps new keys; unwraps rows with its id. */
  current: KeyWrapper;
  /** Only during a KEK rotation (DATA_MASTER_KEY_PREVIOUS). */
  previous: KeyWrapper | null;
};

/**
 * Builds the wrappers from the secrets. Throws EncryptionUnavailableError when the current key
 * is missing or malformed (fail closed); a malformed previous key is ignored with a log line.
 */
export async function masterWrappersFrom(config: MasterKeyConfig): Promise<MasterWrappers> {
  const current = parseMasterKey(config.key);
  if (!current) throw new EncryptionUnavailableError();
  const currentId = config.keyId?.trim() || DEFAULT_KEK_ID;
  let previous: KeyWrapper | null = null;
  if (config.previousKey) {
    const prev = parseMasterKey(config.previousKey);
    const prevId = config.previousKeyId?.trim() ?? "";
    if (prev && KEK_ID_PATTERN.test(prevId) && prevId !== currentId) {
      previous = await secretKeyWrapper(prev, prevId);
    } else {
      console.error("crypto: data_master_key_previous_invalid");
    }
  }
  return { current: await secretKeyWrapper(current, currentId), previous };
}

/** Picks the wrapper that matches a row's kek_id, or throws EncryptionUnavailableError. */
export function wrapperFor(wrappers: MasterWrappers, kekId: string): KeyWrapper {
  if (wrappers.current.id === kekId) return wrappers.current;
  if (wrappers.previous?.id === kekId) return wrappers.previous;
  throw new EncryptionUnavailableError();
}
