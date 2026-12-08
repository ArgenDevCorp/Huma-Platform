/**
 * Active content check of a payslip PDF (decision 46). Looks for `/JavaScript`, `/JS`,
 * `/Launch`, `/EmbeddedFile`, `/RichMedia` and `/XFA` as whole names, only OUTSIDE
 * `stream … endstream` (random compressed bytes would give false positives). `#xx` escapes
 * inside names (`/J#61vaScript`, PDF 1.2+) are decoded first. Partial defense:
 * compressed object streams can hide them; files are always served as attachments from
 * Supabase.
 */
const NAMES = ["JavaScript", "JS", "Launch", "EmbeddedFile", "RichMedia", "XFA"];
/** A name ends at whitespace, a delimiter or the end of the buffer. */
const NAME_PATTERN = new RegExp(`/(?:${NAMES.join("|")})(?=[\\s/(<\\[>]|$)`);

/** A name token: `/` and its regular characters (PDF 32000 7.3.5). */
const NAME_TOKEN = /\/[^\s/()<>[\]{}%]*/g;

/** Decodes `#xx` escapes inside every name, so an escaped name matches its plain spelling. */
function decodeNames(text: string): string {
  return text.replace(NAME_TOKEN, (name) =>
    name.replace(/#([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))),
  );
}

function hasActiveName(text: string): boolean {
  return NAME_PATTERN.test(text) || (text.includes("#") && NAME_PATTERN.test(decodeNames(text)));
}

function latin1(bytes: Uint8Array, from: number, to: number): string {
  let out = "";
  const CHUNK = 0x8000;
  for (let i = from; i < to; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, Math.min(to, i + CHUNK)));
  }
  return out;
}

/** True when the PDF shows active content outside its streams. */
export function hasActiveContent(bytes: Uint8Array): boolean {
  const text = latin1(bytes, 0, bytes.length);
  let pos = 0;
  const streamRe = /stream\r?\n/g;
  for (;;) {
    streamRe.lastIndex = pos;
    const start = streamRe.exec(text);
    const end = start ? start.index : text.length;
    // Skip "endstream" being matched as "stream".
    if (start && start.index >= 3 && text.slice(start.index - 3, start.index) === "end") {
      if (hasActiveName(text.slice(pos, start.index))) return true;
      pos = start.index + start[0].length;
      continue;
    }
    if (hasActiveName(text.slice(pos, end))) return true;
    if (!start) return false;
    const close = text.indexOf("endstream", start.index + start[0].length);
    if (close === -1) return false;
    pos = close + "endstream".length;
  }
}
