/**
 * Content sniffing for uploads (design 3.1). The type comes from the bytes; the browser's
 * MIME type is ignored and the file name only has to agree with what the bytes say.
 */
import {
  ALLOWED_FILE_TYPES,
  FILE_TYPES,
  MAX_FILE_BYTES,
  fileExtension,
  type FileType,
} from "@/lib/files/limits";

export type DetectResult =
  | { ok: true; type: FileType; mime: string; ext: string }
  | { ok: false; code: "empty" | "too_large" | "unsupported_type" | "type_mismatch" };

const MAX_ZIP_ENTRIES = 2000;
const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const EOCD_MIN = 22;
const EOCD_SEARCH = EOCD_MIN + 0xffff;

function startsWith(bytes: Uint8Array, sig: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  return sig.every((b, i) => bytes[offset + i] === b);
}

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/** Detected type of the ZIP container, or null when it is not an allowed OOXML document. */
function detectOoxml(bytes: Uint8Array): "docx" | "xlsx" | null {
  if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.length;
  if (len < EOCD_MIN + 30) return null;

  // End of central directory: scan backwards; the comment length must reach the end exactly.
  let eocd = -1;
  for (let i = len - EOCD_MIN; i >= Math.max(0, len - EOCD_SEARCH); i--) {
    if (
      view.getUint32(i, true) === EOCD_SIG &&
      i + EOCD_MIN + view.getUint16(i + 20, true) === len
    ) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;

  const disk = view.getUint16(eocd + 4, true);
  const cdDisk = view.getUint16(eocd + 6, true);
  const entriesHere = view.getUint16(eocd + 8, true);
  const entries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  // Multi-disk and ZIP64 archives are never produced by Office for 10 MB files.
  if (disk !== 0 || cdDisk !== 0 || entriesHere !== entries) return null;
  if (entries === 0 || entries > MAX_ZIP_ENTRIES) return null;
  if (cdOffset + cdSize > eocd) return null;

  const decoder = new TextDecoder("utf-8", { fatal: false });
  let pos = cdOffset;
  let contentTypes = false;
  let word = false;
  let excel = false;
  for (let n = 0; n < entries; n++) {
    if (pos + 46 > cdOffset + cdSize) return null;
    if (view.getUint32(pos, true) !== CDH_SIG) return null;
    const flags = view.getUint16(pos + 8, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const next = pos + 46 + nameLen + extraLen + commentLen;
    if (next > cdOffset + cdSize) return null;
    // Encrypted entries cannot be inspected (and Office never encrypts this way).
    if (flags & 0x1) return null;
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    const lower = name.toLowerCase();
    if (lower.endsWith("vbaproject.bin")) return null;
    if (name === "[Content_Types].xml") contentTypes = true;
    else if (name === "word/document.xml") word = true;
    else if (name === "xl/workbook.xml") excel = true;
    pos = next;
  }
  if (!contentTypes || word === excel) return null;
  return word ? "docx" : "xlsx";
}

function sniff(bytes: Uint8Array): FileType | null {
  if (startsWith(bytes, ascii("%PDF-"))) return "pdf";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "webp";
  return detectOoxml(bytes);
}

/**
 * Detects the type of an upload from its content. Anything outside the six allowed types
 * (SVG, HTML, XML, GIF, HEIC, plain ZIP, OLE .doc/.xls, executables, text...) is
 * `unsupported_type`; an extension that disagrees with the content is `type_mismatch`.
 */
export function detectFileType(bytes: Uint8Array, fileName: string): DetectResult {
  if (bytes.length === 0) return { ok: false, code: "empty" };
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, code: "too_large" };
  const type = sniff(bytes);
  if (!type || !FILE_TYPES.includes(type)) return { ok: false, code: "unsupported_type" };
  const spec = ALLOWED_FILE_TYPES[type];
  const ext = fileExtension(fileName);
  if (!spec.extensions.includes(ext)) return { ok: false, code: "type_mismatch" };
  // The user's own spelling of a valid extension is kept (".jpeg" stays ".jpeg").
  return { ok: true, type, mime: spec.mime, ext };
}
