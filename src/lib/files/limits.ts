/**
 * Upload limits and the type allowlist (design 3.1, 4.1). Shared by the server (authoritative
 * validation) and the client (`accept` attribute and a UX-only precheck).
 *
 * Changing MAX_FILE_BYTES or the allowlist also needs a new migration that updates the
 * `org-files` bucket (`file_size_limit`, `allowed_mime_types`).
 */
import type { FileErrorCode } from "./types";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Request-size guard for multipart server-function calls (3.5): the file plus form overhead. */
export const MAX_UPLOAD_REQUEST_BYTES = MAX_FILE_BYTES + 256 * 1024;

export const FILE_TYPES = ["pdf", "png", "jpeg", "webp", "docx", "xlsx"] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const ALLOWED_FILE_TYPES: Record<
  FileType,
  { mime: string; extensions: readonly string[]; ext: string }
> = {
  pdf: { mime: "application/pdf", extensions: ["pdf"], ext: "pdf" },
  png: { mime: "image/png", extensions: ["png"], ext: "png" },
  jpeg: { mime: "image/jpeg", extensions: ["jpg", "jpeg"], ext: "jpg" },
  webp: { mime: "image/webp", extensions: ["webp"], ext: "webp" },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extensions: ["docx"],
    ext: "docx",
  },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: ["xlsx"],
    ext: "xlsx",
  },
};

export const ALLOWED_MIME_TYPES: readonly string[] = FILE_TYPES.map(
  (t) => ALLOWED_FILE_TYPES[t].mime,
);

export const RECORD_FILE_TYPES: readonly FileType[] = FILE_TYPES;
export const DOCUMENT_FILE_TYPES: readonly FileType[] = ["pdf"];
export const PREBOARDING_FILE_TYPES: readonly FileType[] = ["pdf", "png", "jpeg", "webp"];

/** Lower-case extension without the dot ("" when there is none). */
export function fileExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** File type whose extensions include `ext`, within `types`. */
export function typeForExtension(ext: string, types: readonly FileType[]): FileType | null {
  return types.find((t) => ALLOWED_FILE_TYPES[t].extensions.includes(ext)) ?? null;
}

/** Value for `<input type="file" accept>`: extensions plus MIME types. */
export function acceptAttr(types: readonly FileType[]): string {
  const exts = types.flatMap((t) => ALLOWED_FILE_TYPES[t].extensions.map((e) => `.${e}`));
  const mimes = types.map((t) => ALLOWED_FILE_TYPES[t].mime);
  return [...exts, ...mimes].join(",");
}

/**
 * Client-side precheck (extension and size). UX only: the server checks the content.
 * Returns the error code to show, or null when the file may be sent.
 */
export function precheckFile(
  file: { name: string; size: number },
  types: readonly FileType[],
): FileErrorCode | null {
  if (file.size <= 0) return "invalid";
  if (file.size > MAX_FILE_BYTES) return "too_large";
  if (!typeForExtension(fileExtension(file.name), types)) return "unsupported_type";
  return null;
}
