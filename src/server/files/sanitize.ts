/**
 * File-name sanitizer (design 3.1). The result is stored as `stored_files.original_name` and
 * used as the download name; it is never part of an object path (objects are named by uuid).
 */

const MAX_BASE = 120;
const FALLBACK_BASE = "documento";

// C0/C1 controls, DEL, bidi marks/overrides/isolates and other invisible format characters.
// Built from a string so the source stays ASCII (no literal invisible characters). Matching
// control characters is the point here.
const INVISIBLE = new RegExp(
  // eslint-disable-next-line no-control-regex
  "[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]",
  "g",
);
const RESERVED = /[<>:"/\\|?*%]/g;

/** Cuts a string to `max` code points without splitting a surrogate pair. */
function cut(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length > max ? chars.slice(0, max).join("") : value;
}

export function sanitizeFileName(name: string, ext: string): string {
  let base = name.normalize("NFC");
  base = base.slice(Math.max(base.lastIndexOf("/"), base.lastIndexOf("\\")) + 1);
  base = base.replace(INVISIBLE, "");
  // Drop the existing extension (the detected one is forced below).
  const dot = base.lastIndexOf(".");
  if (dot >= 0) base = base.slice(0, dot);
  base = base
    .replace(RESERVED, "_")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  base = cut(base, MAX_BASE).replace(/[\s.]+$/g, "");
  if (!base) base = FALLBACK_BASE;
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
  return safeExt ? `${base}.${safeExt}` : base;
}
