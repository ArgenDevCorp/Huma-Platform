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
  return blocks.map((b): DocBlock => {
    switch (b.type) {
      case "paragraph":
      case "heading":
        return { ...b, inlines: fillInlines(b.inlines, opts) };
      case "list":
        return { ...b, items: b.items.map((item) => fillBlocks(item, opts)) };
      case "quote":
        return { ...b, blocks: fillBlocks(b.blocks, opts) };
      case "table":
        return {
          ...b,
          rows: b.rows.map((r) => ({
            ...r,
            cells: r.cells.map((c) => ({ ...c, blocks: fillBlocks(c.blocks, opts) })),
          })),
        };
      default:
        return b;
    }
  });
}

/** Fills a plain-text title (one pass, values literal). */
export function fillTitle(title: string, values: Readonly<Record<string, string>>): string {
  return title
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) =>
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
