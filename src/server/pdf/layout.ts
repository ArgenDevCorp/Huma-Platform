/**
 * Layout of the document tree (decisions 18 and 21). Pure: font widths come from a `Metrics`
 * object, so the tests use fake metrics and the renderer uses pdf-lib's standard fonts.
 *
 * Blocks are flattened into vertical boxes (one per text line, spacers, rules and table rows)
 * with draw operations relative to the box; `paginate` stacks the boxes on pages. Coordinates
 * are in points from the top-left corner of the page; text `y` is the baseline.
 */
import { LIMITS, PdfError, type Align, type DocBlock, type Inline, type Marks } from "./ast";

export type FontKey = "regular" | "bold" | "italic" | "boldItalic";
export type Metrics = { width(text: string, font: FontKey, size: number): number };
export type Color = "text" | "link" | "muted" | "rule";

export type Op =
  | { kind: "text"; x: number; y: number; text: string; font: FontKey; size: number; color: Color }
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width: number;
      color: Color;
    }
  | { kind: "rect"; x: number; y: number; w: number; h: number };

export type Box = {
  height: number;
  ops: Op[];
  kind: "line" | "space" | "rule" | "row" | "break";
  keepWithNext?: boolean;
  tableId?: number;
  headerRow?: boolean;
};

export type FlowContext = {
  metrics: Metrics;
  /** Base font size of the flow. */
  size: number;
  x: number;
  width: number;
  bold?: boolean;
  color?: Color;
};

export const LINE_HEIGHT = 1.35;
const HEADING_SCALE = { 1: 1.8, 2: 1.5, 3: 1.25 } as const;
const LIST_INDENT = 18;
const QUOTE_INDENT = 14;
const CELL_PAD = 4;

let tableSeq = 0;

function fontOf(marks: Marks, forceBold: boolean): FontKey {
  const bold = forceBold || Boolean(marks.bold);
  if (bold && marks.italic) return "boldItalic";
  if (bold) return "bold";
  return marks.italic ? "italic" : "regular";
}

type Part = { text: string; font: FontKey; size: number; marks: Marks; width: number };
type Token =
  | { type: "word"; parts: Part[]; width: number }
  | { type: "space"; width: number }
  | { type: "break" };

function tokenize(inlines: Inline[], size: number, ctx: FlowContext): Token[] {
  const tokens: Token[] = [];
  let word: Part[] | null = null;
  const endWord = () => {
    if (word && word.length) {
      tokens.push({ type: "word", parts: word, width: word.reduce((s, p) => s + p.width, 0) });
    }
    word = null;
  };
  for (const inline of inlines) {
    if (inline.type === "break") {
      endWord();
      tokens.push({ type: "break" });
      continue;
    }
    if (inline.type !== "text") continue; // unfilled variables never reach the layout
    const font = fontOf(inline.marks, Boolean(ctx.bold));
    for (const piece of inline.text.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) {
        endWord();
        const last = tokens[tokens.length - 1];
        if (last?.type !== "space") {
          tokens.push({ type: "space", width: ctx.metrics.width(" ", font, size) });
        }
        continue;
      }
      word ??= [];
      word.push({
        text: piece,
        font,
        size,
        marks: inline.marks,
        width: ctx.metrics.width(piece, font, size),
      });
    }
  }
  endWord();
  return tokens;
}

/** Splits a word wider than the line into chunks that fit. */
function splitWord(word: Extract<Token, { type: "word" }>, max: number, ctx: FlowContext) {
  const chunks: Extract<Token, { type: "word" }>[] = [];
  let current: Part[] = [];
  let width = 0;
  for (const part of word.parts) {
    let buf = "";
    for (const ch of part.text) {
      const w = ctx.metrics.width(buf + ch, part.font, part.size);
      if (width + w > max && (buf || current.length)) {
        if (buf)
          current.push({ ...part, text: buf, width: ctx.metrics.width(buf, part.font, part.size) });
        chunks.push({
          type: "word",
          parts: current,
          width: current.reduce((s, p) => s + p.width, 0),
        });
        current = [];
        width = 0;
        buf = ch;
      } else buf += ch;
    }
    if (buf) {
      const w = ctx.metrics.width(buf, part.font, part.size);
      current.push({ ...part, text: buf, width: w });
      width += w;
    }
  }
  if (current.length) {
    chunks.push({ type: "word", parts: current, width: current.reduce((s, p) => s + p.width, 0) });
  }
  return chunks;
}

type Line = { tokens: Token[]; width: number; hardEnd: boolean };

function breakLines(tokens: Token[], max: number, ctx: FlowContext): Line[] {
  const lines: Line[] = [];
  let cur: Token[] = [];
  let width = 0;
  const push = (hardEnd: boolean) => {
    while (cur.length && cur[cur.length - 1].type === "space") {
      const sp = cur.pop() as { width: number };
      width -= sp.width;
    }
    lines.push({ tokens: cur, width, hardEnd });
    cur = [];
    width = 0;
  };
  const queue = [...tokens];
  while (queue.length) {
    const t = queue.shift()!;
    if (t.type === "break") {
      push(true);
      continue;
    }
    if (t.type === "space") {
      if (cur.length) {
        cur.push(t);
        width += t.width;
      }
      continue;
    }
    if (t.width > max) {
      queue.unshift(...splitWord(t, max, ctx));
      const first = queue.shift()!;
      if (first.type !== "word") continue;
      if (cur.length && width + first.width > max) push(false);
      cur.push(first);
      width += first.width;
      continue;
    }
    if (cur.length && width + t.width > max) push(false);
    cur.push(t);
    width += t.width;
  }
  if (cur.length || !lines.length) push(true);
  else lines[lines.length - 1].hardEnd = true;
  return lines;
}

function lineBoxes(
  inlines: Inline[],
  size: number,
  align: Align,
  ctx: FlowContext,
  keepLastWithNext = false,
): Box[] {
  const lh = size * LINE_HEIGHT;
  const baseline = lh * 0.78;
  const tokens = tokenize(inlines, size, ctx);
  if (!tokens.length) return [{ height: lh, ops: [], kind: "line" }];
  const lines = breakLines(tokens, ctx.width, ctx);
  return lines.map((line, idx) => {
    const ops: Op[] = [];
    const spaces = line.tokens.filter((t) => t.type === "space").length;
    const extra = ctx.width - line.width;
    let x = ctx.x;
    let gap = 0;
    if (align === "center") x += extra / 2;
    else if (align === "right") x += extra;
    else if (align === "justify" && !line.hardEnd && spaces > 0) gap = extra / spaces;
    for (const t of line.tokens) {
      if (t.type === "space") {
        x += t.width + gap;
        continue;
      }
      if (t.type !== "word") continue;
      for (const p of t.parts) {
        const color: Color = p.marks.link ? "link" : (ctx.color ?? "text");
        ops.push({ kind: "text", x, y: baseline, text: p.text, font: p.font, size: p.size, color });
        if (p.marks.underline) {
          ops.push({
            kind: "line",
            x1: x,
            y1: baseline + size * 0.12,
            x2: x + p.width,
            y2: baseline + size * 0.12,
            width: Math.max(0.5, size / 18),
            color,
          });
        }
        if (p.marks.strike) {
          ops.push({
            kind: "line",
            x1: x,
            y1: baseline - size * 0.28,
            x2: x + p.width,
            y2: baseline - size * 0.28,
            width: Math.max(0.5, size / 18),
            color,
          });
        }
        x += p.width;
      }
    }
    return {
      height: lh,
      ops,
      kind: "line" as const,
      keepWithNext: keepLastWithNext && idx === lines.length - 1,
    };
  });
}

const space = (h: number): Box => ({ height: h, ops: [], kind: "space" });

function shift(ops: Op[], dx: number, dy: number): Op[] {
  return ops.map((op) => {
    if (op.kind === "text") return { ...op, x: op.x + dx, y: op.y + dy };
    if (op.kind === "line")
      return { ...op, x1: op.x1 + dx, x2: op.x2 + dx, y1: op.y1 + dy, y2: op.y2 + dy };
    return { ...op, x: op.x + dx, y: op.y + dy };
  });
}

/** Stacks boxes into one (cells, header and footer areas). Page breaks are ignored. */
export function stack(boxes: Box[]): { height: number; ops: Op[] } {
  let y = 0;
  const ops: Op[] = [];
  for (const b of boxes) {
    if (b.kind === "break") continue;
    ops.push(...shift(b.ops, 0, y));
    y += b.height;
  }
  return { height: y, ops };
}

function tableBoxes(block: Extract<DocBlock, { type: "table" }>, ctx: FlowContext): Box[] {
  const id = ++tableSeq;
  const cols = Math.max(...block.rows.map((r) => r.cells.reduce((s, c) => s + c.colspan, 0)));
  const colW = ctx.width / cols;
  const boxes: Box[] = [];
  for (const row of block.rows) {
    let col = 0;
    const cells = row.cells.map((cell) => {
      const span = Math.min(cell.colspan, cols - col);
      const x = ctx.x + col * colW;
      col += span;
      const content = stack(
        flatten(cell.blocks, {
          ...ctx,
          x: x + CELL_PAD,
          width: Math.max(10, span * colW - 2 * CELL_PAD),
          bold: cell.header || ctx.bold,
        }),
      );
      return { x, w: span * colW, content };
    });
    const height =
      Math.max(ctx.size * LINE_HEIGHT, ...cells.map((c) => c.content.height)) + 2 * CELL_PAD;
    const ops: Op[] = [];
    if (row.header) {
      for (const c of cells) ops.push({ kind: "rect", x: c.x, y: 0, w: c.w, h: height });
    }
    for (const c of cells) ops.push(...shift(c.content.ops, 0, CELL_PAD));
    const right = ctx.x + col * colW;
    const line = (x1: number, y1: number, x2: number, y2: number): Op => ({
      kind: "line",
      x1,
      y1,
      x2,
      y2,
      width: 0.5,
      color: "rule",
    });
    ops.push(line(ctx.x, 0, right, 0), line(ctx.x, height, right, height));
    ops.push(line(ctx.x, 0, ctx.x, height));
    for (const c of cells) ops.push(line(c.x + c.w, 0, c.x + c.w, height));
    boxes.push({ height, ops, kind: "row", tableId: id, headerRow: row.header });
  }
  boxes.push(space(ctx.size * 0.6));
  return boxes;
}

/** Flattens blocks into boxes for a flow of width `ctx.width` starting at `ctx.x`. */
export function flatten(blocks: DocBlock[], ctx: FlowContext, depth = 0): Box[] {
  if (depth > LIMITS.maxDepth) throw new PdfError("layout_failed", ["depth"]);
  const out: Box[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case "paragraph":
        out.push(...lineBoxes(b.inlines, ctx.size, b.align, ctx), space(ctx.size * 0.5));
        break;
      case "heading": {
        const size = ctx.size * HEADING_SCALE[b.level];
        out.push(space(ctx.size * 0.4));
        out.push(...lineBoxes(b.inlines, size, b.align, { ...ctx, bold: true }, true));
        out.push(space(ctx.size * 0.3));
        break;
      }
      case "list": {
        b.items.forEach((item, idx) => {
          const inner = flatten(
            item,
            { ...ctx, x: ctx.x + LIST_INDENT, width: ctx.width - LIST_INDENT },
            depth + 1,
          );
          const marker = b.ordered ? `${idx + 1}.` : "•";
          const mw = ctx.metrics.width(marker, "regular", ctx.size);
          const first = inner.find((x) => x.kind === "line");
          const lh = ctx.size * LINE_HEIGHT;
          const op: Op = {
            kind: "text",
            x: ctx.x + LIST_INDENT - mw - 4,
            y: lh * 0.78,
            text: marker,
            font: "regular",
            size: ctx.size,
            color: ctx.color ?? "text",
          };
          if (first) first.ops = [...first.ops, op];
          else inner.unshift({ height: lh, ops: [op], kind: "line" });
          // Items inside a list do not add the paragraph spacing twice.
          if (inner.length > 1 && inner[inner.length - 1].kind === "space") {
            inner[inner.length - 1] = space(ctx.size * 0.15);
          }
          out.push(...inner);
        });
        out.push(space(ctx.size * 0.4));
        break;
      }
      case "quote": {
        const inner = flatten(
          b.blocks,
          { ...ctx, x: ctx.x + QUOTE_INDENT, width: ctx.width - QUOTE_INDENT, color: "muted" },
          depth + 1,
        );
        const barX = ctx.x + 3;
        for (const box of inner) {
          if (box.kind === "break") continue;
          box.ops = [
            ...box.ops,
            { kind: "line", x1: barX, y1: 0, x2: barX, y2: box.height, width: 2, color: "rule" },
          ];
        }
        out.push(...inner);
        break;
      }
      case "rule":
        out.push({
          height: ctx.size * 1.2,
          kind: "rule",
          ops: [
            {
              kind: "line",
              x1: ctx.x,
              y1: ctx.size * 0.6,
              x2: ctx.x + ctx.width,
              y2: ctx.size * 0.6,
              width: 0.75,
              color: "rule",
            },
          ],
        });
        break;
      case "pageBreak":
        out.push({ height: 0, ops: [], kind: "break" });
        break;
      case "table":
        out.push(...tableBoxes(b, ctx));
        break;
    }
  }
  return out;
}

export type PageFrame = { top: number; bottom: number };

/** Places boxes on pages. Returns the ops of each page (absolute coordinates). */
export function paginate(
  boxes: Box[],
  frame: PageFrame,
  maxPages: number = LIMITS.maxPages,
): Op[][] {
  const capacity = frame.bottom - frame.top;
  const pages: Op[][] = [[]];
  let y = frame.top;
  let empty = true;
  const headers = new Map<number, Box[]>();
  for (const b of boxes) {
    if (b.kind === "row" && b.headerRow && b.tableId !== undefined) {
      const list = headers.get(b.tableId) ?? [];
      list.push(b);
      headers.set(b.tableId, list);
    }
  }
  const newPage = () => {
    pages.push([]);
    if (pages.length > maxPages) throw new PdfError("too_many_pages");
    y = frame.top;
    empty = true;
  };
  const place = (b: Box) => {
    pages[pages.length - 1].push(...shift(b.ops, 0, y));
    y += b.height;
    empty = false;
  };
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.kind === "break") {
      if (!empty) newPage();
      continue;
    }
    if (b.kind === "space") {
      if (empty) continue;
      if (y + b.height > frame.bottom) {
        newPage();
        continue;
      }
      place(b);
      continue;
    }
    if (b.kind === "row" && b.height > capacity) throw new PdfError("layout_row_too_tall");
    let need = b.height;
    if (b.keepWithNext) {
      const next = boxes.slice(i + 1).find((x) => x.kind !== "space");
      if (next && next.kind !== "break") need += next.height;
    }
    if (y + need > frame.bottom && !empty) {
      newPage();
      if (b.kind === "row" && !b.headerRow && b.tableId !== undefined) {
        for (const h of headers.get(b.tableId) ?? []) place(h);
      }
    }
    place(b);
  }
  // A trailing page break never leaves an empty last page.
  while (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();
  return pages;
}
