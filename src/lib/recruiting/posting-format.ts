export type PostingBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] };

const BULLET = /^\s*[-*•]\s+/;

/**
 * Plain text to blocks: blank lines split paragraphs, "- " lines make lists and a short
 * line followed by a list (or paragraph) without a final period reads as a heading.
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
        paragraph.length === 0 &&
        trimmed.length <= 60 &&
        !/[.:;,]$/.test(trimmed) &&
        next !== undefined;
      if (isHeading) blocks.push({ type: "heading", text: trimmed });
      else paragraph.push(trimmed);
    });
    flushParagraph();
    flushList();
  }
  return blocks;
}
