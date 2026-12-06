/** File display helpers of the record's document manager (B22 T1, from Legajos). */
import { ALLOWED_FILE_TYPES, FILE_TYPES } from "@/lib/files/limits";
import { docCategoryLabelBySlug } from "@/lib/doc-categories";
import type { EmployeeFileRow } from "@/lib/files/types";

const DASH = "—";

/** "1.2 MB" / "220 KB": units are the same in both languages. */
export function formatBytes(bytes: number | null, lang: string): string {
  if (bytes === null) return DASH;
  const locale = lang === "en" ? "en-US" : "es-AR";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}

/** Short type label from the stored MIME type ("PDF", "JPG"…). */
export function fileTypeLabel(mime: string | null): string {
  if (!mime) return DASH;
  const type = FILE_TYPES.find((ft) => ALLOWED_FILE_TYPES[ft].mime === mime);
  return type ? ALLOWED_FILE_TYPES[type].ext.toUpperCase() : mime;
}

/** Folder label of a file row: default category label or the custom folder name. */
export function fileFolderLabel(row: EmployeeFileRow, t: (key: string) => string): string {
  if (row.category) return docCategoryLabelBySlug(row.category, t);
  return row.folderName ?? DASH;
}
