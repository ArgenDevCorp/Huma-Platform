/**
 * Safe Markdown subset for company news. Parses to a small tree that the app renders as React
 * elements: raw HTML is never interpreted (it stays literal text), and links only keep http(s)
 * and mailto targets. Supported: paragraphs, line breaks, "#"/"##"/"###" headings, "-"/"*" and
 * "1." lists, "> " quotes, **bold**, *italic* / _italic_, `code` and [text](url) links.
 */
export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "br" };

export type Block =
  | { type: "heading"; level: 2 | 3 | 4; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "quote"; children: Inline[] };

const MAX_DEPTH = 4;

/** http(s) and mailto only; anything else (javascript:, data:, relative paths) is dropped. */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  if (!/^(https?:\/\/|mailto:)/i.test(href)) return null;
  if (/[\s<>"']/.test(href)) return null;
  try {
    const url = new URL(href);
    if (!["http:", "https:", "mailto:"].includes(url.protocol)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function pushText(out: Inline[], text: string) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.text += text;
  else out.push({ type: "text", text });
}

/** Inline parsing of one block's text ("\n" becomes a line break). */
export function parseInline(src: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length && /[\\`*_[\]()#>-]/.test(src[i + 1])) {
      pushText(out, src[i + 1]);
      i += 2;
      continue;
    }
    if (ch === "\n") {
      out.push({ type: "br" });
      i++;
      continue;
    }
    if (ch === "`") {
      const end = src.indexOf("`", i + 1);
      if (end > i + 1) {
        out.push({ type: "code", text: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (depth < MAX_DEPTH && src.startsWith("**", i)) {
      const end = src.indexOf("**", i + 2);
      if (end > i + 2) {
        out.push({ type: "strong", children: parseInline(src.slice(i + 2, end), depth + 1) });
        i = end + 2;
        continue;
      }
    }
    if (depth < MAX_DEPTH && (ch === "*" || ch === "_") && src[i + 1] && src[i + 1] !== " ") {
      const end = src.indexOf(ch, i + 1);
      // "_" inside a word (snake_case) stays literal.
      const wordChar = ch === "_" && i > 0 && /\w/.test(src[i - 1]);
      if (end > i + 1 && src[end - 1] !== " " && !wordChar) {
        out.push({ type: "em", children: parseInline(src.slice(i + 1, end), depth + 1) });
        i = end + 1;
        continue;
      }
    }
    if (depth < MAX_DEPTH && ch === "[") {
      const close = src.indexOf("](", i + 1);
      const end = close > i ? src.indexOf(")", close + 2) : -1;
      if (close > i && end > close) {
        const href = safeHref(src.slice(close + 2, end));
        const label = parseInline(src.slice(i + 1, close), depth + 1);
        if (href) {
          out.push({ type: "link", href, children: label });
        } else {
          // Unsafe target: keep only the label.
          for (const node of label) {
            if (node.type === "text") pushText(out, node.text);
            else out.push(node);
          }
        }
        i = end + 1;
        continue;
      }
    }
    pushText(out, ch);
    i++;
  }
  return out;
}

const HEADING = /^(#{1,3})\s+(.*)$/;
const BULLET = /^\s*[-*]\s+(.*)$/;
const ORDERED = /^\s*\d{1,3}[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;

/** Block parsing; blank lines separate paragraphs. */
export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "paragraph", children: parseInline(para.join("\n")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({
        type: "heading",
        level: (h[1].length + 1) as 2 | 3 | 4,
        children: parseInline(h[2].trim()),
      });
      continue;
    }
    const bullet = BULLET.exec(line);
    const ordered = bullet ? null : ORDERED.exec(line);
    if (bullet || ordered) {
      flush();
      const isOrdered = !!ordered;
      const re = isOrdered ? ORDERED : BULLET;
      const items: Inline[][] = [];
      let j = i;
      for (; j < lines.length; j++) {
        const m = re.exec(lines[j]);
        if (!m) break;
        items.push(parseInline(m[1]));
      }
      blocks.push({ type: "list", ordered: isOrdered, items });
      i = j - 1;
      continue;
    }
    if (QUOTE.test(line)) {
      flush();
      const quoted: string[] = [];
      let j = i;
      for (; j < lines.length; j++) {
        const m = QUOTE.exec(lines[j]);
        if (!m) break;
        quoted.push(m[1]);
      }
      blocks.push({ type: "quote", children: parseInline(quoted.join("\n")) });
      i = j - 1;
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

/** Plain text of a body (for previews): the parsed text without any markup. */
export function markdownExcerpt(src: string, max = 180): string {
  const text = (nodes: Inline[]): string =>
    nodes
      .map((n) =>
        n.type === "text" || n.type === "code" ? n.text : n.type === "br" ? " " : text(n.children),
      )
      .join("");
  const plain = parseMarkdown(src)
    .map((b) => (b.type === "list" ? b.items.map(text).join(" · ") : text(b.children)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}
