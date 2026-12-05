/**
 * Crypto errors (docs/B10-ENCRYPTION.md §6). Messages are fixed codes: never a key, a value or
 * an envelope.
 */

/** No usable master key (missing, malformed) or the org keys cannot be unwrapped with it. */
export class EncryptionUnavailableError extends Error {
  constructor() {
    super("encryption_unavailable");
    this.name = "EncryptionUnavailableError";
  }
}

/** A value cannot be decrypted (bad tag, wrong AAD, unknown key version, unknown prefix). */
export class DecryptError extends Error {
  constructor(public readonly reason: "format" | "version" | "tag") {
    super(`decrypt_failed:${reason}`);
    this.name = "DecryptError";
  }
}
