/**
 * Server-side validation of one uploaded file (design 3.1, 3.4): size → magic bytes →
 * sanitized name → sha256 → scanner. Nothing is stored here.
 */
import type { FileType } from "@/lib/files/limits";
import type { FileScanStatus } from "@/lib/files/types";
import { FileError } from "./errors";
import { MAX_FILE_BYTES } from "./limits";
import { detectFileType } from "./magic-bytes";
import { sanitizeFileName } from "./sanitize";
import { getScanner } from "./scanner";

export type ValidatedUpload = {
  id: string;
  bytes: Uint8Array<ArrayBuffer>;
  type: FileType;
  mime: string;
  ext: string;
  originalName: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: FileScanStatus;
};

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function validateUpload(
  file: File,
  allowed: readonly FileType[],
): Promise<ValidatedUpload> {
  // Declared size first: an oversized file is rejected without reading it again.
  if (file.size > MAX_FILE_BYTES) throw new FileError("too_large");
  if (file.size === 0) throw new FileError("invalid");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectFileType(bytes, file.name);
  if (!detected.ok) {
    throw new FileError(detected.code === "empty" ? "invalid" : detected.code);
  }
  if (!allowed.includes(detected.type)) throw new FileError("unsupported_type");

  const sha256 = await sha256Hex(bytes);
  const verdict = await getScanner().scan(bytes, {
    mime: detected.mime,
    size: bytes.length,
    sha256,
  });
  if (verdict.status === "infected") throw new FileError("file_infected");

  return {
    id: crypto.randomUUID(),
    bytes,
    type: detected.type,
    mime: detected.mime,
    ext: detected.ext,
    originalName: sanitizeFileName(file.name, detected.ext),
    sizeBytes: bytes.length,
    sha256,
    scanStatus: verdict.status,
  };
}

/** `p_file` argument of the file RPCs (design 1.7). */
export function rpcFile(upload: ValidatedUpload) {
  return {
    id: upload.id,
    originalName: upload.originalName,
    mimeType: upload.mime,
    sizeBytes: upload.sizeBytes,
    sha256: upload.sha256,
    scanStatus: upload.scanStatus,
  };
}
