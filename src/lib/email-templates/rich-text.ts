/**
 * Rich-text template bodies. Pure (no DOM): runs in the browser, in server functions and in
 * the mail worker (Cloudflare Workers has no DOMParser).
 *
 * A body is either legacy plain text (rendered with line breaks, as before) or HTML written by
 * the templates editor. HTML bodies always start with a block tag, so the format is detected
 * from the content (`isHtmlBody`) and existing rows keep working without a migration.
 *
 * HTML is never trusted: `sanitizeTemplateHtml` parses the markup and rebuilds it from an
 * allowlist of tags and attributes (no `style`, no event handlers, links only http/https/mailto).
 * The server sanitizes on save and again when rendering a mail (the RPCs are callable directly,
 * so the write-side pass alone is not enough), and the app sanitizes before previewing.
 *
 * Variables stay as literal `{{nombre}}` text; the editor shows them as chips
 * (`<span data-variable="nombre">{{nombre}}</span>`).
 */

const BLOCK_START = /^\s*<(p|h[1-3]|ul|ol|table|blockquote|hr|div)[\s>/]/i;

/** Company block key (B16, decision 33). */
export const BLOCK_KEY = /^[a-z][a-z_]{1,39}$/;

/** True when the body was written by the rich editor (HTML), false for legacy plain text. */
export function isHtmlBody(body: string): boolean {
  return BLOCK_START.test(body);
}

const ALIGN = new Set(["left", "center", "right", "justify"]);

/** Allowed tags → allowed attributes. */
const TAGS: Record<string, readonly string[]> = {
  p: ["data-align"],
  h1: ["data-align"],
  h2: ["data-align"],
  h3: ["data-align"],
  strong: [],
  b: [],
  em: [],
  i: [],
  u: [],
  s: [],
  br: [],
  hr: ["data-page-break"],
  ul: [],
  ol: [],
  li: [],
  blockquote: [],
  a: ["href"],
  span: ["data-variable"],
  table: [],
  thead: [],
  tbody: [],
  tr: [],
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
  // B16: company block placeholder, always empty (decision 35).
  div: ["data-block"],
};

const VOID = new Set(["br", "hr"]);
/** Tags dropped together with everything inside them. */
const DROP_CONTENT = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "template",
  "textarea",
  "title",
  "noscript",
  "xmp",
  "svg",
  "math",
  "select",
  "head",
  "colgroup",
]);

const ENTITY = /^&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/i;

function escapeText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "&") out += ENTITY.test(text.slice(i, i + 40)) ? "&" : "&amp;";
    else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else out += ch;
  }
  return out;
}

export function escapeHtmlValue(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/gi, (all, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    return NAMED[e.toLowerCase()] ?? all;
  });
}

function safeHref(raw: string): string | null {
  // eslint-disable-next-line no-control-regex
  const value = decodeEntities(raw).replace(/[\u0000- \u007f]+/g, "");
  if (!value || value.includes("{") || value.includes("}")) return null;
  if (!/^(https?:\/\/|mailto:)/i.test(value)) return null;
  return value.slice(0, 2000);
}

type Attr = [name: string, value: string];

/** Parses `name="v" name='v' name=v name` up to the end of the tag. */
function parseAttrs(src: string): Attr[] {
  const attrs: Attr[] = [];
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of src.matchAll(re)) {
    attrs.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? ""]);
  }
  return attrs;
}

/** Index of the `>` closing a tag that starts at `start`, honoring quoted values. */
function tagEnd(html: string, start: number): number {
  let quote: string | null = null;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ">") return i;
  }
  return -1;
}

export type SanitizeOptions = {
  /**
   * Mail output: adds inline styles (mail clients ignore stylesheets), turns `data-align` into
   * `text-align` and unwraps variable chips. Mails are not under the app CSP.
   */
  email?: boolean;
};

const EMAIL_STYLE: Record<string, string> = {
  p: "margin:0 0 16px",
  h1: "margin:0 0 16px;font-size:24px;line-height:1.3",
  h2: "margin:0 0 14px;font-size:20px;line-height:1.3",
  h3: "margin:0 0 12px;font-size:17px;line-height:1.3",
  ul: "margin:0 0 16px;padding-left:24px",
  ol: "margin:0 0 16px;padding-left:24px",
  blockquote: "margin:0 0 16px;padding-left:12px;border-left:3px solid #d1d5db;color:#4b5563",
  table: "border-collapse:collapse;margin:0 0 16px;width:100%",
  th: "border:1px solid #d1d5db;padding:6px 8px;text-align:left;background:#f9fafb",
  td: "border:1px solid #d1d5db;padding:6px 8px;vertical-align:top",
  hr: "border:0;border-top:1px solid #e5e7eb;margin:16px 0",
  a: "color:#2563eb",
};

function renderAttrs(tag: string, attrs: Attr[], email: boolean): string | null {
  const allowed = TAGS[tag];
  let out = "";
  let align = "";
  let variable = "";
  let block = "";
  let pageBreak = false;
  for (const [name, value] of attrs) {
    if (!allowed.includes(name)) continue;
    if (name === "href") {
      const href = safeHref(value);
      if (href) out += ` href="${escapeHtmlValue(href)}"`;
    } else if (name === "data-align") {
      if (ALIGN.has(value)) align = value;
    } else if (name === "data-variable") {
      if (/^[a-z_]{1,40}$/.test(value)) variable = value;
    } else if (name === "data-block") {
      if (BLOCK_KEY.test(value)) block = value;
    } else if (name === "data-page-break") {
      pageBreak = true;
    } else if (name === "colspan" || name === "rowspan") {
      const n = Number(value);
      if (Number.isInteger(n) && n > 1 && n <= 20) out += ` ${name}="${n}"`;
    }
  }
  if (tag === "span" && !variable) return null; // plain spans are unwrapped
  if (tag === "div") return block && !email ? ` data-block="${block}"` : null;
  if (tag === "hr" && pageBreak) return email ? null : " data-page-break";
  if (email) {
    if (tag === "span") return null;
    if (tag === "a") out += ' target="_blank" rel="noopener noreferrer"';
    const style = [EMAIL_STYLE[tag], align && align !== "left" ? `text-align:${align}` : ""]
      .filter(Boolean)
      .join(";");
    if (style) out += ` style="${style}"`;
  } else {
    if (align && align !== "left") out += ` data-align="${align}"`;
    if (variable) out += ` data-variable="${variable}"`;
    if (tag === "a") out += ' rel="noopener noreferrer nofollow"';
  }
  return out;
}

/** Index right after the `</tag>` that closes an element whose content starts at `from`. */
function skipElement(html: string, from: number, tag: string): number {
  const re = new RegExp(`<(/?)${tag}(?![a-z0-9])[^>]*>`, "gi");
  re.lastIndex = from;
  let depth = 1;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return m.index + m[0].length;
  }
  return html.length;
}

/** Rebuilds `html` keeping only allowlisted tags/attributes; text is always escaped. */
export function sanitizeTemplateHtml(html: string, opts: SanitizeOptions = {}): string {
  const email = Boolean(opts.email);
  const out: string[] = [];
  /** Open allowed tags; `null` marks an allowed tag that was unwrapped (no output). */
  const stack: { tag: string; emitted: boolean }[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      out.push(escapeText(html.slice(i)));
      break;
    }
    if (lt > i) out.push(escapeText(html.slice(i, lt)));
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)/.exec(html.slice(lt, lt + 40));
    if (!m) {
      // `<!doctype`, `<?xml`, a lone `<`: declarations are dropped, a lone `<` is text.
      if (/^<[!?]/.test(html.slice(lt, lt + 2))) {
        const end = html.indexOf(">", lt);
        i = end === -1 ? html.length : end + 1;
      } else {
        out.push("&lt;");
        i = lt + 1;
      }
      continue;
    }
    const end = tagEnd(html, lt + m[0].length);
    if (end === -1) {
      // Unterminated tag: drop the rest.
      break;
    }
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    const rawAttrs = html.slice(lt + m[0].length, end);
    i = end + 1;

    if (!closing && DROP_CONTENT.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, "i").exec(html.slice(i));
      i = close ? i + close.index + close[0].length : html.length;
      continue;
    }
    if (!(tag in TAGS)) continue;

    if (closing) {
      const idx = stack.map((s) => s.tag).lastIndexOf(tag);
      if (idx === -1) continue;
      while (stack.length > idx) {
        const s = stack.pop()!;
        if (s.emitted) out.push(`</${s.tag}>`);
      }
      continue;
    }
    const parsed = parseAttrs(rawAttrs);
    const attrs = renderAttrs(tag, parsed, email);
    if (VOID.has(tag)) {
      // Mail output drops page breaks (renderAttrs returns null for them).
      if (attrs !== null || tag !== "hr") out.push(`<${tag}${attrs ?? ""}>`);
      continue;
    }
    if (tag === "div" && parsed.some(([n, v]) => n === "data-block" && BLOCK_KEY.test(v))) {
      // A block placeholder never has content: skip to its closing tag (nested divs counted).
      i = skipElement(html, i, "div");
      if (attrs !== null) out.push(`<div${attrs}></div>`);
      continue;
    }
    if (stack.length >= 40) continue; // absurd nesting
    if (attrs === null) {
      stack.push({ tag, emitted: false });
      continue;
    }
    out.push(`<${tag}${attrs}>`);
    stack.push({ tag, emitted: true });
  }
  while (stack.length) {
    const s = stack.pop()!;
    if (s.emitted) out.push(`</${s.tag}>`);
  }
  return out.join("");
}

/** Legacy plain text → editor HTML (paragraphs and line breaks), variables as chips. */
export function textToEditorHtml(text: string): string {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) return "<p></p>";
  return paragraphs
    .map((p) => `<p>${escapeHtmlValue(p).replace(/\n/g, "<br>")}</p>`)
    .join("")
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, '<span data-variable="$1">{{$1}}</span>');
}

/** Any stored body → sanitized editor HTML with variable chips. */
export function bodyToEditorHtml(body: string): string {
  if (!isHtmlBody(body)) return textToEditorHtml(body);
  return sanitizeTemplateHtml(body).replace(
    /(<span data-variable="[a-z_]+">)?\{\{\s*([a-z_]+)\s*\}\}(<\/span>)?/g,
    '<span data-variable="$2">{{$2}}</span>',
  );
}

/** Replaces `{{var}}` in sanitized HTML with escaped values (unknown → `fallback(name)`). */
export function fillHtmlVariables(
  html: string,
  values: Record<string, string>,
  fallback: (name: string) => string = () => "",
): string {
  return html.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) =>
    escapeHtmlValue(values[k] || fallback(k)),
  );
}

/** HTML → readable plain text (mail text part, copy to clipboard, list previews). */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(td|th)>/gi, "\t")
    .replace(/<hr[^>]*>/gi, "\n----\n")
    .replace(/<\/(p|h[1-6]|blockquote|tr|ul|ol|table)>/gi, "\n\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Any stored body → plain text. */
export function bodyToText(body: string): string {
  return isHtmlBody(body) ? htmlToText(sanitizeTemplateHtml(body)) : body;
}

/** Body to store: HTML from the editor sanitized; empty editor → empty string. */
export function normalizeStoredBody(body: string): string {
  if (!isHtmlBody(body)) return body;
  const clean = sanitizeTemplateHtml(body);
  // A body with only a company block (e.g. just the signature) is not empty.
  return htmlToText(clean) || usedBlocks(clean).length ? clean : "";
}

const BLOCK_TAG = /<div data-block="([a-z][a-z_]{1,39})"><\/div>/g;

/** Keys of the company blocks used by sanitized HTML (B16). */
export function usedBlocks(html: string): string[] {
  return [...new Set([...html.matchAll(BLOCK_TAG)].map((m) => m[1]))].sort();
}

/**
 * Replaces each block placeholder of sanitized HTML with the block's sanitized body (without
 * inner blocks: no recursion). Unknown or archived keys → empty.
 */
export function expandBlocks(html: string, blocks: Readonly<Record<string, string>>): string {
  const clean = sanitizeTemplateHtml(html);
  return clean.replace(BLOCK_TAG, (_, key: string) => {
    const body = Object.prototype.hasOwnProperty.call(blocks, key) ? blocks[key] : "";
    return body ? sanitizeTemplateHtml(body).replace(BLOCK_TAG, "") : "";
  });
}
