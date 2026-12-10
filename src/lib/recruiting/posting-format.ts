export type PostingBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] };

const BULLET = /^\s*[-*•]\s+/;

/**
 * Plain text to blocks: blank lines split paragraphs, "- " lines make lists and a short
 * line reads as a heading only when it clearly is one (see looksLikeHeading), so wrapped
 * sentences ("Buscamos una persona proactiva
con experiencia") stay paragraphs.
 * Text only: nothing here is rendered as HTML.
 */
export function parsePostingDescription(text: string | null | undefined): PostingBlock[] {
  const blocks: PostingBlock[] = [];
  const chunks = (text ?? "").replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  for (const chunk of chunks) {
    const lines = chunk.split("\n").filter((line) => line.trim());
    let paragraph: string[] = [];
    let list: string[] = [];
    const flushParagraph = () => {
      if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join("\n") });
      paragraph = [];
    };
    const flushList = () => {
      if (list.length) blocks.push({ type: "list", items: list });
      list = [];
    };
    lines.forEach((line, index) => {
      if (BULLET.test(line)) {
        flushParagraph();
        list.push(line.replace(BULLET, "").trim());
        return;
      }
      flushList();
      const trimmed = line.trim();
      const next = lines[index + 1];
      const isHeading =
        paragraph.length === 0 && next !== undefined && looksLikeHeading(trimmed, next);
      if (isHeading) blocks.push({ type: "heading", text: trimmed });
      else paragraph.push(trimmed);
    });
    flushParagraph();
    flushList();
  }
  return blocks;
}

/**
 * A heading: a short line ending in ":" or followed by a list, or a short label (up to four
 * words, no digits, no final punctuation) followed by a line that starts a new sentence.
 */
function looksLikeHeading(line: string, next: string): boolean {
  if (line.length > 60) return false;
  if (line.endsWith(":")) return true;
  if (/[.;,!?…]$/.test(line)) return false;
  if (BULLET.test(next)) return true;
  const words = line.split(/\s+/).length;
  const nextStartsSentence = /^\p{Lu}/u.test(next.trim());
  return words <= 4 && !/\d/.test(line) && nextStartsSentence;
}
