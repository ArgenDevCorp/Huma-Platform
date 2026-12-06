/**
 * Sanitized template HTML → DocBlock[] (decision 17, step 3). Pure and tolerant: the input
 * already went through `sanitizeTemplateHtml`, but the parser never assumes well-formed markup
 * (unclosed tags, loose text and empty tables are handled). Variables are recognized only when
 * written literally as `{{key}}`; entity-encoded braces stay text (matches what the database saw
 * when it computed `uses_sensitive`).
 */
import { decodeEntities } from "@/lib/email-templates/rich-text";
import { LIMITS, PdfError, type Align, type DocBlock, type Inline, type Marks } from "./ast";

type Node = { tag: string; attrs: Record<string, string>; children: Child[] };
type Child = Node | string;

const VOID = new Set(["br", "hr"]);
const ALIGNS = new Set(["left", "center", "right", "justify"]);

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of src.matchAll(re)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

/** Minimal tree builder over sanitized HTML. */
export function buildTree(html: string): Node {
  const root: Node = { tag: "#root", attrs: {}, children: [] };
  const stack: Node[] = [root];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g;
  let last = 0;
  for (const m of html.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) stack[stack.length - 1].children.push(html.slice(last, idx));
    last = idx + m[0].length;
    const tag = m[2].toLowerCase();
    if (m[1] === "/") {
      const at = stack.map((n) => n.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const node: Node = { tag, attrs: parseAttrs(m[3]), children: [] };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(tag) && !m[3].trim().endsWith("/") && stack.length <= 60) stack.push(node);
  }
  if (last < html.length) stack[stack.length - 1].children.push(html.slice(last));
  return root;
}

const VAR = /\{\{\s*([a-z_]+)\s*\}\}/g;

function textInlines(raw: string, marks: Marks): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of raw.matchAll(VAR)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ type: "text", text: decodeEntities(raw.slice(last, idx)), marks });
    out.push({ type: "var", key: m[1], marks });
    last = idx + m[0].length;
  }
  if (last < raw.length) out.push({ type: "text", text: decodeEntities(raw.slice(last)), marks });
  return out;
}

function collectInlines(children: Child[], marks: Marks, out: Inline[]): void {
  for (const c of children) {
    if (typeof c === "string") {
      // HTML whitespace collapses; line breaks come only from <br>.
      out.push(...textInlines(c.replace(/\s+/g, " "), marks));
      continue;
    }
    switch (c.tag) {
      case "br":
        out.push({ type: "break" });
        break;
      case "strong":
      case "b":
        collectInlines(c.children, { ...marks, bold: true }, out);
        break;
      case "em":
      case "i":
        collectInlines(c.children, { ...marks, italic: true }, out);
        break;
      case "u":
        collectInlines(c.children, { ...marks, underline: true }, out);
        break;
      case "s":
        collectInlines(c.children, { ...marks, strike: true }, out);
        break;
      case "a":
        collectInlines(c.children, { ...marks, link: true, underline: true }, out);
        break;
      default:
        collectInlines(c.children, marks, out);
    }
  }
}

function trimInlines(inlines: Inline[]): Inline[] {
  const out = [...inlines];
  const first = out[0];
  if (first?.type === "text") out[0] = { ...first, text: first.text.replace(/^\s+/, "") };
  const lastIdx = out.length - 1;
  const last = out[lastIdx];
  if (last?.type === "text") out[lastIdx] = { ...last, text: last.text.replace(/\s+$/, "") };
  return out.filter((i) => i.type !== "text" || i.text.length > 0);
}

function alignOf(node: Node): Align {
  const a = node.attrs["data-align"];
  return ALIGNS.has(a) ? (a as Align) : "left";
}

const BLOCK_TAGS = new Set(["p", "h1", "h2", "h3", "ul", "ol", "blockquote", "hr", "table", "div"]);

function toBlocks(children: Child[], depth: number): DocBlock[] {
  if (depth > LIMITS.maxDepth) throw new PdfError("layout_failed", ["depth"]);
  const out: DocBlock[] = [];
  let loose: Child[] = [];
  const flush = () => {
    const inlines: Inline[] = [];
    collectInlines(loose, {}, inlines);
    const trimmed = trimInlines(inlines);
    if (trimmed.length) out.push({ type: "paragraph", align: "left", inlines: trimmed });
    loose = [];
  };
  for (const c of children) {
    if (typeof c === "string" || !BLOCK_TAGS.has(c.tag)) {
      loose.push(c);
      continue;
    }
    flush();
    switch (c.tag) {
      case "p": {
        const inlines: Inline[] = [];
        collectInlines(c.children, {}, inlines);
        out.push({ type: "paragraph", align: alignOf(c), inlines: trimInlines(inlines) });
        break;
      }
      case "h1":
      case "h2":
      case "h3": {
        const inlines: Inline[] = [];
        collectInlines(c.children, {}, inlines);
        out.push({
          type: "heading",
          level: Number(c.tag[1]) as 1 | 2 | 3,
          align: alignOf(c),
          inlines: trimInlines(inlines),
        });
        break;
      }
      case "ul":
      case "ol": {
        const items = c.children
          .filter((x): x is Node => typeof x !== "string" && x.tag === "li")
          .map((li) => toBlocks(li.children, depth + 1));
        if (items.length) out.push({ type: "list", ordered: c.tag === "ol", items });
        break;
      }
      case "blockquote":
        out.push({ type: "quote", blocks: toBlocks(c.children, depth + 1) });
        break;
      case "hr":
        out.push("data-page-break" in c.attrs ? { type: "pageBreak" } : { type: "rule" });
        break;
      case "div":
        // An unexpanded company block renders empty; any other div is unwrapped.
        if (!("data-block" in c.attrs)) out.push(...toBlocks(c.children, depth + 1));
        break;
      case "table": {
        const block = toTable(c, depth);
        if (block) out.push(block);
        break;
      }
    }
  }
  flush();
  return out;
}

function toTable(table: Node, depth: number): DocBlock | null {
  const rows: { node: Node; head: boolean }[] = [];
  const walk = (n: Node, inHead: boolean) => {
    for (const c of n.children) {
      if (typeof c === "string") continue;
      if (c.tag === "tr") rows.push({ node: c, head: inHead });
      else if (c.tag === "thead") walk(c, true);
      else if (c.tag === "tbody") walk(c, false);
    }
  };
  walk(table, false);
  if (rows.length > LIMITS.maxRows) throw new PdfError("layout_failed", ["rows"]);
  const out = rows
    .map(({ node, head }) => {
      const cells = node.children
        .filter((x): x is Node => typeof x !== "string" && (x.tag === "td" || x.tag === "th"))
        .map((cell) => {
          const span = Number(cell.attrs.colspan);
          return {
            colspan: Number.isInteger(span) && span > 1 ? Math.min(span, LIMITS.maxColumns) : 1,
            header: cell.tag === "th",
            blocks: toBlocks(cell.children, depth + 1),
          };
        });
      return { header: head || (cells.length > 0 && cells.every((c) => c.header)), cells };
    })
    .filter((r) => r.cells.length > 0);
  if (!out.length) return null;
  const cols = Math.max(...out.map((r) => r.cells.reduce((s, c) => s + c.colspan, 0)));
  if (cols > LIMITS.maxColumns) throw new PdfError("layout_failed", ["columns"]);
  return { type: "table", rows: out };
}

export function parseTemplateHtml(html: string): DocBlock[] {
  return toBlocks(buildTree(html).children, 0);
}
