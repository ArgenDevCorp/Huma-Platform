/**
 * Fills variables on the tree (decision 17, step 4). One pass over the `var` inlines: a value is
 * plain text (never HTML, never re-scanned for `{{…}}`), and only keys of the value map are
 * filled. Keys outside the map render empty; keys listed in `blank` render as a fill-in line.
 */
import type { DocBlock, Inline } from "./ast";

export const BLANK_LINE = "__________";

export type FillOptions = {
  values: Readonly<Record<string, string>>;
  /** Keys that render as a line to fill in by hand (allowBlank). */
  blank?: ReadonlySet<string>;
};

function fillInlines(inlines: Inline[], opts: FillOptions): Inline[] {
  const out: Inline[] = [];
  for (const i of inlines) {
    if (i.type !== "var") {
      out.push(i);
      continue;
    }
    const has = Object.prototype.hasOwnProperty.call(opts.values, i.key);
    const value = has ? opts.values[i.key] : "";
    const text = value === "" && opts.blank?.has(i.key) ? BLANK_LINE : value;
    // A multi-line value (long_text field) keeps its breaks.
    text.split(/\r\n?|\n/).forEach((line, idx) => {
      if (idx > 0) out.push({ type: "break" });
      if (line) out.push({ type: "text", text: line, marks: i.marks });
    });
  }
  return out;
}

export function fillBlocks(blocks: DocBlock[], opts: FillOptions): DocBlock[] {
  return mapInlines(blocks, (inlines) => fillInlines(inlines, opts));
}

/** Applies `fn` to every inline list of the tree (paragraphs and headings, at any depth). */
function mapInlines(blocks: DocBlock[], fn: (inlines: Inline[]) => Inline[]): DocBlock[] {
  return blocks.map((b): DocBlock => {
    switch (b.type) {
      case "paragraph":
      case "heading":
        return { ...b, inlines: fn(b.inlines) };
      case "list":
        return { ...b, items: b.items.map((item) => mapInlines(item, fn)) };
      case "quote":
        return { ...b, blocks: mapInlines(b.blocks, fn) };
      case "table":
        return {
          ...b,
          rows: b.rows.map((r) => ({
            ...r,
            cells: r.cells.map((c) => ({ ...c, blocks: mapInlines(c.blocks, fn) })),
          })),
        };
      default:
        return b;
    }
  });
}

/**
 * Drops every `var` whose key is not in `allowed`. The sanitizer can join `{{` and `key}}`
 * (comments, unwrapped spans, unknown tags), so the tree may show variables the database never
 * saw when it computed `uses_sensitive` and checked the block allowlist: those never render.
 */
export function keepVariables(blocks: DocBlock[], allowed: ReadonlySet<string>): DocBlock[] {
  return mapInlines(blocks, (inlines) =>
    inlines.filter((i) => i.type !== "var" || allowed.has(i.key)),
  );
}

/**
 * Fills a plain-text title (one pass, values literal). ASCII spaces only inside the braces, so
 * every key filled here is one `private.doc_template_check_text` saw (decision 7).
 */
export function fillTitle(title: string, values: Readonly<Record<string, string>>): string {
  return title
    .replace(/\{\{[ \t]*([a-z_]+)[ \t]*\}\}/g, (_, k: string) =>
      Object.prototype.hasOwnProperty.call(values, k) ? values[k].replace(/[\r\n]+/g, " ") : "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Every variable key used by the tree (for the precheck and `generated_documents.variables`). */
export function usedVariables(blocks: DocBlock[]): string[] {
  const keys = new Set<string>();
  const walk = (list: DocBlock[]) => {
    for (const b of list) {
      if (b.type === "paragraph" || b.type === "heading") {
        for (const i of b.inlines) if (i.type === "var") keys.add(i.key);
      } else if (b.type === "list") b.items.forEach(walk);
      else if (b.type === "quote") walk(b.blocks);
      else if (b.type === "table") b.rows.forEach((r) => r.cells.forEach((c) => walk(c.blocks)));
    }
  };
  walk(blocks);
  return [...keys].sort();
}
