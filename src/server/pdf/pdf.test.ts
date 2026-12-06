import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_PAGE_SETTINGS } from "@/lib/doc-templates/types";
import { PdfError, type DocBlock } from "./ast";
import { BLANK_LINE, fillBlocks, fillTitle, usedVariables } from "./fill-ast";
import { flatten, paginate, type Metrics } from "./layout";
import { parseTemplateHtml } from "./parse-html";
import { renderTemplatePdf, templateTree } from "./index";
import { inputUnsupportedChars } from "./render";
import { normalizeDocText, unsupportedChars } from "./winansi";
import { CERTIFICATE, CONTRACT, LONG_DOCUMENT, SAMPLE_VALUES } from "./__fixtures__";

const fake: Metrics = { width: (text, _font, size) => text.length * size * 0.5 };

function texts(blocks: DocBlock[]): string {
  const out: string[] = [];
  const walk = (list: DocBlock[]) => {
    for (const b of list) {
      if (b.type === "paragraph" || b.type === "heading") {
        for (const i of b.inlines)
          out.push(i.type === "text" ? i.text : i.type === "var" ? `{${i.key}}` : "\n");
      } else if (b.type === "list") b.items.forEach(walk);
      else if (b.type === "quote") walk(b.blocks);
      else if (b.type === "table") b.rows.forEach((r) => r.cells.forEach((c) => walk(c.blocks)));
    }
  };
  walk(blocks);
  return out.join("");
}

describe("parse-html", () => {
  it("parses every allowed tag", () => {
    const tree = parseTemplateHtml(
      '<h1 data-align="center">T</h1><h2>a</h2><h3>b</h3><p data-align="justify"><strong>x</strong><em>y</em><u>z</u><s>w</s><a href="https://a.b">l</a><br>n</p><ul><li><p>1</p><ol><li><p>2</p></li></ol></li></ul><blockquote><p>q</p></blockquote><hr><hr data-page-break><table><tbody><tr><th><p>h</p></th></tr><tr><td colspan="2"><p>c</p></td></tr></tbody></table>',
    );
    expect(tree.map((b) => b.type)).toEqual([
      "heading",
      "heading",
      "heading",
      "paragraph",
      "list",
      "quote",
      "rule",
      "pageBreak",
      "table",
    ]);
    expect(tree[0]).toMatchObject({ level: 1, align: "center" });
    const p = tree[3] as Extract<DocBlock, { type: "paragraph" }>;
    expect(p.align).toBe("justify");
    expect(
      p.inlines.map((i) => (i.type === "text" ? i.marks : null)).filter(Boolean),
    ).toContainEqual({
      link: true,
      underline: true,
    });
    const table = tree[8] as Extract<DocBlock, { type: "table" }>;
    expect(table.rows[0].header).toBe(true);
    expect(table.rows[1].cells[0].colspan).toBe(2);
  });

  it("decodes entities but never turns encoded braces into variables", () => {
    const tree = parseTemplateHtml("<p>&amp; &#123;&#123;cuil&#125;&#125; {{nombre}}</p>");
    expect(texts(tree)).toBe("& {{cuil}} {nombre}");
    expect(usedVariables(tree)).toEqual(["nombre"]);
  });

  it("tolerates garbage", () => {
    expect(texts(parseTemplateHtml("loose <p>unclosed <strong>bold"))).toBe("looseunclosed bold");
    expect(parseTemplateHtml("<table></table>")).toEqual([]);
    expect(parseTemplateHtml('<div data-block="firma"></div>')).toEqual([]);
  });

  it("rejects absurd nesting", () => {
    const deep = "<blockquote>".repeat(12) + "<p>x</p>" + "</blockquote>".repeat(12);
    expect(() => parseTemplateHtml(deep)).toThrow(PdfError);
  });
});

describe("fill-ast", () => {
  it("fills values literally, in one pass", () => {
    const tree = fillBlocks(parseTemplateHtml("<p>Hola {{nombre}} {{otra}}</p>"), {
      values: { nombre: "<b>{{cuil}}</b>\nx" },
    });
    expect(texts(tree)).toBe("Hola <b>{{cuil}}</b>\nx ");
  });

  it("keys outside the map render empty, blanks as a line", () => {
    const tree = fillBlocks(parseTemplateHtml("<p>{{cuil}}|{{campo_x}}</p>"), {
      values: { campo_x: "" },
      blank: new Set(["campo_x"]),
    });
    expect(texts(tree)).toBe(`|${BLANK_LINE}`);
  });

  it("encoded braces stay text even if the map has the key", () => {
    const tree = fillBlocks(parseTemplateHtml("<p>&#123;&#123;cuil&#125;&#125;</p>"), {
      values: { cuil: "20-1-3" },
    });
    expect(texts(tree)).toBe("{{cuil}}");
  });

  it("fills titles without line breaks", () => {
    expect(
      fillTitle("Constancia – {{nombre}} {{apellido}}", { nombre: "A\nB", apellido: "C" }),
    ).toBe("Constancia – A B C");
  });
});

describe("layout", () => {
  const ctx = { metrics: fake, size: 10, x: 0, width: 100 };

  it("wraps lines and splits words longer than the line", () => {
    const boxes = flatten(parseTemplateHtml(`<p>aaaa bbbb cccc dddd ${"x".repeat(50)}</p>`), ctx);
    const lines = boxes.filter((b) => b.kind === "line");
    expect(lines.length).toBeGreaterThanOrEqual(4);
  });

  it("justifies every line but the last", () => {
    const boxes = flatten(
      parseTemplateHtml('<p data-align="justify">aa bb cc dd ee ff gg hh ii</p>'),
      ctx,
    );
    const lines = boxes.filter((b) => b.kind === "line");
    const lastX = (b: (typeof lines)[number]) => {
      const t = b.ops.filter((o) => o.kind === "text");
      const o = t[t.length - 1];
      return o.kind === "text" ? o.x + fake.width(o.text, "regular", 10) : 0;
    };
    expect(lastX(lines[0])).toBeCloseTo(100, 5);
    expect(lastX(lines[lines.length - 1])).toBeLessThan(100);
  });

  it("paginates and keeps a heading with the next line", () => {
    const html = "<p>x</p>".repeat(9) + "<h2>Title</h2><p>after</p>";
    const pages = paginate(flatten(parseTemplateHtml(html), ctx), { top: 0, bottom: 140 });
    const page2 = pages[1]
      .filter((o) => o.kind === "text")
      .map((o) => (o.kind === "text" ? o.text : ""));
    expect(page2).toContain("Title");
  });

  it("repeats the table header row and rejects a row taller than a page", () => {
    const rows = Array.from({ length: 30 }, (_, i) => `<tr><td><p>r${i}</p></td></tr>`).join("");
    const html = `<table><tbody><tr><th><p>H</p></th></tr>${rows}</tbody></table>`;
    const pages = paginate(flatten(parseTemplateHtml(html), ctx), { top: 0, bottom: 200 });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page.some((o) => o.kind === "text" && o.text === "H")).toBe(true);
    }
    const tall = `<table><tbody><tr><td>${"<p>x</p>".repeat(40)}</td></tr></tbody></table>`;
    expect(() => paginate(flatten(parseTemplateHtml(tall), ctx), { top: 0, bottom: 100 })).toThrow(
      "layout_row_too_tall",
    );
  });

  it("limits pages", () => {
    const html = Array.from({ length: 40 }, () => "<p>x</p><hr data-page-break>").join("");
    expect(() => paginate(flatten(parseTemplateHtml(html), ctx), { top: 0, bottom: 200 })).toThrow(
      "too_many_pages",
    );
  });
});

describe("winansi", () => {
  it("accepts cp1252 and reports the rest with their code", () => {
    expect(unsupportedChars("Ñandú €–“”•")).toEqual([]);
    expect(unsupportedChars("Łukasz 中")).toEqual(["U+0141 Ł", "U+4E2D 中"]);
    expect(unsupportedChars("a\u0001")).toEqual(["U+0001"]);
  });

  it("normalizes NFC and strips invisible characters", () => {
    expect(normalizeDocText("a\u200Bb\uFEFF")).toBe("ab");
    expect(normalizeDocText("e\u0301")).toBe("é");
    expect(unsupportedChars("e\u0301\u200B")).toEqual([]);
  });

  it("covers the whole cp1252 printable table", () => {
    const decoder = new TextDecoder("windows-1252");
    const all = decoder.decode(
      Uint8Array.from({ length: 224 }, (_, i) => i + 32).filter((b) => b !== 0x7f),
    );
    expect(unsupportedChars(all.replace(/[\u0080-\u009f]/g, ""))).toEqual([]);
  });
});

describe("render", () => {
  const base = {
    settings: DEFAULT_PAGE_SETTINGS,
    blocks: {},
    values: SAMPLE_VALUES,
    logo: null,
    meta: {
      title: "Constancia",
      subject: "Constancia v1",
      lang: "es" as const,
      createdAt: new Date(),
    },
    labels: { page: "Página {n} de {total}" },
    reference: "Ref. 3f9a1c2e · Constancia v1",
    notice: null,
  };

  it("renders the three fixtures as valid PDFs with metadata", async () => {
    for (const [body, min, max] of [
      [CERTIFICATE, 1, 1],
      [CONTRACT, 2, 4],
      [LONG_DOCUMENT, 10, 30],
    ] as const) {
      const out = await renderTemplatePdf({ ...base, body });
      expect(out.pages).toBeGreaterThanOrEqual(min);
      expect(out.pages).toBeLessThanOrEqual(max);
      const doc = await PDFDocument.load(out.bytes, { updateMetadata: false });
      expect(doc.getPageCount()).toBe(out.pages);
      expect(doc.getTitle()).toBe("Constancia");
      expect(doc.getProducer()).toBe("HUMA");
    }
  });

  it("embeds a PNG logo and skips WebP with a warning", async () => {
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      ),
      (c) => c.charCodeAt(0),
    );
    const ok = await renderTemplatePdf({
      ...base,
      body: CERTIFICATE,
      logo: { bytes: png, mime: "image/png" },
    });
    expect(ok.warnings).toEqual([]);
    const webp = new TextEncoder().encode("RIFF....WEBPVP8 ");
    const skipped = await renderTemplatePdf({
      ...base,
      body: CERTIFICATE,
      logo: { bytes: webp, mime: "image/webp" },
    });
    expect(skipped.warnings).toEqual(["logo_unsupported_format"]);
  });

  it("refuses characters outside WinAnsi", async () => {
    await expect(
      renderTemplatePdf({
        ...base,
        body: "<p>{{nombre_completo}}</p>",
        values: { nombre_completo: "Łukasz" },
      }),
    ).rejects.toThrow("unsupported_characters");
    expect(
      inputUnsupportedChars({
        body: templateTree("<p>ok</p>", {}),
        header: [],
        footer: [],
        settings: DEFAULT_PAGE_SETTINGS,
        logo: null,
        meta: base.meta,
        labels: base.labels,
        reference: null,
        notice: null,
      }),
    ).toEqual([]);
  });

  it("expands company blocks in header, footer and body", async () => {
    const tree = templateTree(
      '<p>a</p><div data-block="firma"></div>',
      { firma: "<p>Firma {{empresa}}</p>" },
      {
        values: { empresa: "ACME" },
      },
    );
    expect(texts(tree)).toBe("aFirma ACME");
  });
});

describe("variables the database never saw (security review)", () => {
  const values = { ...SAMPLE_VALUES, cuil: "20-12345678-3", nombre: "Ana" };
  const hostile = [
    "<p>{{<!-- x -->cuil}}</p>",
    "<p>{{<span>cuil</span>}}</p>",
    "<p>{{<font>cuil</font>}}</p>",
    "<p>{{<!doctype x>cuil}}</p>",
    "<p>{{\u00a0cuil}}</p>",
    "<p>{{\u2003cuil\u2003}}</p>",
  ];
  for (const body of hostile) {
    it(`never fills a variable that is not literal in the stored HTML: ${JSON.stringify(body)}`, () => {
      const tree = templateTree(body, {}, { values });
      expect(texts(tree)).not.toContain("20-12345678-3");
      expect(usedVariables(templateTree(body, {}))).not.toContain("cuil");
    });
  }

  it("company blocks only get company variables, inline and in header/footer", async () => {
    const blocks = { firma: "<p>{{nombre}} {{<span>cuil</span>}} {{empresa}}</p>" };
    const tree = templateTree('<p>{{nombre}}</p><div data-block="firma"></div>', blocks, {
      values: { ...values, empresa: "ACME" },
    });
    const t = texts(tree);
    expect(t).toContain("Ana");
    expect(t).toContain("ACME");
    expect(t).not.toContain("20-12345678-3");
    expect(t.match(/Ana/g)?.length).toBe(1);
  });

  it("titles only fill literal ASCII-spaced keys", () => {
    const title = fillTitle("Doc {{\u00a0cuil}} {{ nombre }}", values);
    expect(title).not.toContain("20-12345678-3");
    expect(title).toContain("Ana");
  });
});
