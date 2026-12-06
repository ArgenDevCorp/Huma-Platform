/**
 * WinAnsi (cp1252) support for the standard PDF fonts (decision 16). Pure: no server imports, so
 * the doc-templates service, the precheck and the engine share one table.
 */

/** Windows-1252 characters outside Latin-1 that the standard fonts can encode. */
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Invisible format characters that come from copy and paste (Word, web). */
const INVISIBLE = /[\u200B-\u200F\u2060\uFEFF]/g;

/** True when the standard fonts can draw `ch` (one code point). Tabs and breaks count. */
export function isWinAnsi(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp === 0x09 || cp === 0x0a || cp === 0x0d) return true;
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return false;
  return cp <= 0xff || CP1252_EXTRA.has(ch);
}

/** NFC, without invisible format characters (copy and paste from Word or the web). */
export function normalizeDocText(text: string): string {
  return text.normalize("NFC").replace(INVISIBLE, "");
}

/** Unsupported characters of `text`, unique, as "U+0142 ł" (never the whole value). */
export function unsupportedChars(text: string): string[] {
  const out = new Set<string>();
  for (const ch of normalizeDocText(text)) {
    if (isWinAnsi(ch)) continue;
    const cp = ch.codePointAt(0) ?? 0;
    const code = `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
    out.add(cp < 0x20 || (cp >= 0x7f && cp < 0xa0) ? code : `${code} ${ch}`);
    if (out.size >= 10) break;
  }
  return [...out];
}

/** Normalized text with control characters (tabs and breaks included) turned into spaces. */
export function drawableText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return normalizeDocText(text).replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
}
