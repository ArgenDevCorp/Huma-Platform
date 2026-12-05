/**
 * Blind index of the document (docs/B10-ENCRYPTION.md §3):
 * hex(HMAC-SHA256(IK_org, "doc:v1:" || type || ":" || normalize(number))).
 */
import { buf, toHex, utf8 } from "./encoding";

export const DOCUMENT_HMAC_PATTERN = /^[0-9a-f]{64}$/;

/** Upper case, without dots, dashes and whitespace: `12.345.678` = `12345678`. */
export function normalizeDocument(number: string): string {
  return number.toUpperCase().replace(/[.\-\s]/g, "");
}

export async function documentHmac(
  indexKey: CryptoKey,
  documentType: string,
  documentNumber: string,
): Promise<string> {
  const message = `doc:v1:${documentType}:${normalizeDocument(documentNumber)}`;
  const mac = await crypto.subtle.sign("HMAC", indexKey, buf(utf8.encode(message)));
  return toHex(new Uint8Array(mac));
}
