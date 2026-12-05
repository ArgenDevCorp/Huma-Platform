/**
 * clamd INSTREAM protocol helpers (pure, unit tested). See clamd(8): the client sends
 * `zINSTREAM\0`, then chunks prefixed by their length as a 4-byte big-endian integer, and a
 * zero-length chunk to finish. clamd answers `stream: OK\0` or `stream: <Signature> FOUND\0`.
 */

export const CHUNK_SIZE = 64 * 1024;

export function encodeInstream(bytes: Uint8Array, chunkSize = CHUNK_SIZE): Uint8Array {
  const chunks = Math.ceil(bytes.length / chunkSize);
  const command = new TextEncoder().encode("zINSTREAM\0");
  const out = new Uint8Array(command.length + bytes.length + 4 * chunks + 4);
  out.set(command, 0);
  const view = new DataView(out.buffer);
  let offset = command.length;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const part = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    view.setUint32(offset, part.length, false);
    out.set(part, offset + 4);
    offset += 4 + part.length;
  }
  view.setUint32(offset, 0, false);
  return out;
}

export type ClamdVerdict =
  | { status: "clean" }
  | { status: "infected"; signature: string }
  | { status: "error"; reason: string };

export function parseClamdReply(raw: string): ClamdVerdict {
  const line = raw.replace(/\0+$/, "").trim();
  const body = line.replace(/^stream:\s*/, "");
  if (body === "OK") return { status: "clean" };
  const found = /^(.+) FOUND$/.exec(body);
  if (found) return { status: "infected", signature: found[1] };
  // Includes "INSTREAM size limit exceeded. ERROR": never treat as clean.
  return { status: "error", reason: body.slice(0, 200) };
}

/** Constant-time comparison of the bearer token. */
export function tokenMatches(header: string | null, token: string): boolean {
  if (!header || !header.startsWith("Bearer ")) return false;
  const a = new TextEncoder().encode(header.slice(7));
  const b = new TextEncoder().encode(token);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
