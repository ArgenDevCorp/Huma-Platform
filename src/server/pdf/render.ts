/**
 * Draws a laid-out document with pdf-lib (decisions 19 to 22): standard fonts (Helvetica or
 * Times, four variants), letterhead with the company logo (PNG or JPEG only) and an optional
 * header block, footer block, "Page n of N" (second pass), a small reference line and the
 * document metadata. No JavaScript, forms or attachments; `useObjectStreams: false`.
 * pdf-lib is imported lazily so it stays out of the rest of the bundle.
 */
import type { PageSettings } from "@/lib/doc-templates/types";
import { PdfError, type DocBlock } from "./ast";
import {
  flatten,
  paginate,
  stack,
  type Color,
  type FontKey,
  type Metrics,
  type Op,
} from "./layout";
import { drawableText, unsupportedChars } from "./winansi";

export type RenderInput = {
  body: DocBlock[];
  header: DocBlock[];
  footer: DocBlock[];
  settings: PageSettings;
  logo: { bytes: Uint8Array; mime: string } | null;
  meta: { title: string; subject: string; lang: "es" | "en"; createdAt: Date };
  /** Texts in the document's language. `page` has `{n}` and `{total}`. */
  labels: { page: string };
  /** Full reference line, e.g. "Ref. 3f9a1c2e · Constancia de trabajo v3", or null. */
  reference: string | null;
  /** Final fixed line (acknowledgement notice in sign mode), or null. */
  notice: string | null;
};

export type RenderedPdf = { bytes: Uint8Array<ArrayBuffer>; pages: number; warnings: string[] };

const PAGE_SIZES = { A4: [595.28, 841.89], LETTER: [612, 792], LEGAL: [612, 1008] } as const;
const MARGINS = {
  normal: { v: 72, h: 71 },
  narrow: { v: 36, h: 36 },
  wide: { v: 72, h: 85 },
} as const;
const LOGO_MAX_H = 36;
const LOGO_MAX_W = 160;

const COLORS: Record<Color, [number, number, number]> = {
  text: [0.07, 0.07, 0.07],
  link: [0.15, 0.39, 0.92],
  muted: [0.35, 0.35, 0.35],
  rule: [0.6, 0.6, 0.6],
};

function collectTexts(blocks: DocBlock[], out: string[]): void {
  for (const b of blocks) {
    if (b.type === "paragraph" || b.type === "heading") {
      for (const i of b.inlines) if (i.type === "text") out.push(i.text);
    } else if (b.type === "list") b.items.forEach((it) => collectTexts(it, out));
    else if (b.type === "quote") collectTexts(b.blocks, out);
    else if (b.type === "table")
      b.rows.forEach((r) => r.cells.forEach((c) => collectTexts(c.blocks, out)));
  }
}

/** Unsupported characters anywhere in the input (the engine re-checks what the precheck saw). */
export function inputUnsupportedChars(input: RenderInput): string[] {
  const texts: string[] = [input.meta.title, input.labels.page];
  if (input.reference) texts.push(input.reference);
  if (input.notice) texts.push(input.notice);
  collectTexts(input.body, texts);
  collectTexts(input.header, texts);
  collectTexts(input.footer, texts);
  return unsupportedChars(texts.join("\n"));
}

function isPng(b: Uint8Array) {
  return b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
}
function isJpeg(b: Uint8Array) {
  return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

export async function renderPdf(input: RenderInput): Promise<RenderedPdf> {
  const bad = inputUnsupportedChars(input);
  if (bad.length) throw new PdfError("unsupported_characters", bad);

  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const s = input.settings;
  const names =
    s.font === "serif"
      ? [
          StandardFonts.TimesRoman,
          StandardFonts.TimesRomanBold,
          StandardFonts.TimesRomanItalic,
          StandardFonts.TimesRomanBoldItalic,
        ]
      : [
          StandardFonts.Helvetica,
          StandardFonts.HelveticaBold,
          StandardFonts.HelveticaOblique,
          StandardFonts.HelveticaBoldOblique,
        ];
  const [regular, bold, italic, boldItalic] = await Promise.all(names.map((n) => doc.embedFont(n)));
  const fonts = { regular, bold, italic, boldItalic } as const;
  const metrics: Metrics = {
    width: (text, font, size) => fonts[font].widthOfTextAtSize(drawableText(text), size),
  };

  const warnings: string[] = [];
  let logo: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (s.header.logo && input.logo) {
    if (isPng(input.logo.bytes)) logo = await doc.embedPng(input.logo.bytes);
    else if (isJpeg(input.logo.bytes)) logo = await doc.embedJpg(input.logo.bytes);
    else warnings.push("logo_unsupported_format");
  }

  const [pw, ph] = PAGE_SIZES[s.pageSize];
  const m = MARGINS[s.margins];
  const width = pw - 2 * m.h;
  const base = s.fontSize;
  const small = Math.max(7, base - 2);

  // Header area: logo and/or block, from half the top margin.
  let logoW = 0;
  let logoH = 0;
  if (logo) {
    const scale = Math.min(LOGO_MAX_H / logo.height, LOGO_MAX_W / logo.width, 1);
    logoW = logo.width * scale;
    logoH = logo.height * scale;
  }
  // The header block goes to the right of the logo, vertically centered with it.
  const dx = logo ? logoW + 12 : 0;
  const headerBlock = stack(
    flatten(input.header, { metrics, size: small, x: m.h + dx, width: width - dx, color: "muted" }),
  );
  const headerH = Math.max(logoH, headerBlock.height);
  const headerTop = Math.max(18, m.v / 2);
  const top = headerH > 0 ? Math.max(m.v, headerTop + headerH + 10) : m.v;

  // Footer area: block + page numbers / reference line.
  const footerBlock = stack(
    flatten(input.footer, { metrics, size: small, x: m.h, width, color: "muted" }),
  );
  const metaLine =
    s.footer.pageNumbers !== "none" || (s.footer.reference && input.reference) ? small * 1.6 : 0;
  const footerH = footerBlock.height + metaLine;
  const footerBottom = ph - Math.max(18, m.v / 2);
  const bottom = footerH > 0 ? Math.min(ph - m.v, footerBottom - footerH - 10) : ph - m.v;

  const body = flatten(input.body, { metrics, size: base, x: m.h, width });
  if (input.notice) {
    body.push(
      ...flatten(
        [
          {
            type: "paragraph",
            align: "left",
            inlines: [{ type: "text", text: input.notice, marks: { italic: true } }],
          },
        ],
        { metrics, size: small, x: m.h, width, color: "muted" },
      ),
    );
  }
  const pages = paginate(body, { top, bottom });
  const total = pages.length;

  const draw = (page: ReturnType<typeof doc.addPage>, ops: Op[], dy: number) => {
    for (const op of ops) {
      if (op.kind === "text") {
        const text = drawableText(op.text);
        if (!text.trim()) continue;
        page.drawText(text, {
          x: op.x,
          y: ph - (op.y + dy),
          size: op.size,
          font: fonts[op.font as FontKey],
          color: rgb(...COLORS[op.color]),
        });
      } else if (op.kind === "line") {
        page.drawLine({
          start: { x: op.x1, y: ph - (op.y1 + dy) },
          end: { x: op.x2, y: ph - (op.y2 + dy) },
          thickness: op.width,
          color: rgb(...COLORS[op.color]),
        });
      } else {
        page.drawRectangle({
          x: op.x,
          y: ph - (op.y + dy) - op.h,
          width: op.w,
          height: op.h,
          color: rgb(0.94, 0.94, 0.94),
        });
      }
    }
  };

  pages.forEach((ops, idx) => {
    const page = doc.addPage([pw, ph]);
    const n = idx + 1;
    if (!s.header.firstPageOnly || n === 1) {
      if (logo) {
        page.drawImage(logo, { x: m.h, y: ph - headerTop - logoH, width: logoW, height: logoH });
      }
      draw(
        page,
        headerBlock.ops,
        headerTop + (logo ? Math.max(0, (logoH - headerBlock.height) / 2) : 0),
      );
    }
    draw(page, ops, 0);
    const footerTop = footerBottom - footerH;
    draw(page, footerBlock.ops, footerTop);
    if (metaLine) {
      const y = ph - (footerTop + footerBlock.height + small * 1.2);
      const color = rgb(...COLORS.muted);
      if (s.footer.reference && input.reference) {
        page.drawText(drawableText(input.reference), {
          x: m.h,
          y,
          size: small,
          font: regular,
          color,
        });
      }
      if (s.footer.pageNumbers !== "none") {
        const label = input.labels.page.replace("{n}", String(n)).replace("{total}", String(total));
        const w = regular.widthOfTextAtSize(label, small);
        const x =
          s.footer.pageNumbers === "left" && !(s.footer.reference && input.reference)
            ? m.h
            : s.footer.pageNumbers === "center"
              ? (pw - w) / 2
              : pw - m.h - w;
        page.drawText(label, { x, y, size: small, font: regular, color });
      }
    }
  });

  doc.setTitle(drawableText(input.meta.title), { showInWindowTitleBar: true });
  doc.setSubject(drawableText(input.meta.subject));
  doc.setProducer("HUMA");
  doc.setCreator("HUMA");
  doc.setLanguage(input.meta.lang === "en" ? "en" : "es-AR");
  doc.setCreationDate(input.meta.createdAt);
  doc.setModificationDate(input.meta.createdAt);
  const bytes = await doc.save({ useObjectStreams: false });
  if (bytes.length > 10 * 1024 * 1024) throw new PdfError("layout_failed", ["size"]);
  return { bytes: new Uint8Array(bytes), pages: total, warnings };
}
