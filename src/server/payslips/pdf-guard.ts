/**
 * Active content check of a payslip PDF (decision 46). Looks for `/JavaScript`, `/JS`,
 * `/Launch`, `/EmbeddedFile`, `/RichMedia` and `/XFA` as whole names, only OUTSIDE
 * `stream … endstream` (random compressed bytes would give false positives). Partial defense:
 * compressed object streams can hide them; files are always served as attachments from
 * Supabase.
 */
const NAMES = ["JavaScript", "JS", "Launch", "EmbeddedFile", "RichMedia", "XFA"];
/** A name ends at whitespace, a delimiter or the end of the buffer. */
const NAME_PATTERN = new RegExp(`/(?:${NAMES.join("|")})(?=[\\s/(<\\[>]|$)`);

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
      if (NAME_PATTERN.test(text.slice(pos, start.index))) return true;
      pos = start.index + start[0].length;
      continue;
    }
    if (NAME_PATTERN.test(text.slice(pos, end))) return true;
    if (!start) return false;
    const close = text.indexOf("endstream", start.index + start[0].length);
    if (close === -1) return false;
    pos = close + "endstream".length;
  }
}
