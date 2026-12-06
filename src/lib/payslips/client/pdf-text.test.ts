import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { groupPages } from "./group-pages";
import { pageIdentifiers } from "./identifiers";
import { openPdf, pageText, selfCheck } from "./pdf-text";
import { splitPdf } from "./split";

type PdfJs = typeof import("pdfjs-dist");

const A = "20123456786";
const B = "27012345688";

async function pdfWithPages(texts: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of texts) {
    const page = doc.addPage([500, 200]);
    page.drawText(text, { x: 20, y: 100, size: 12, font });
  }
  return doc.save();
}

// Node: the legacy build runs pdf.js with its fake worker.
const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfJs;

describe("pdf-text", () => {
  it("extracts CUILs per page and groups them", async () => {
    const bytes = await pdfWithPages([
      "Empresa CUIT 30-71234567-1 Empleado CUIL 20-12345678-6",
      "Hoja 2 sin identificador",
      `Empleado CUIL ${B}`,
    ]);
    const doc = await openPdf(pdfjs, bytes);
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      pages.push(pageIdentifiers(await pageText(doc, n), "30712345671", null));
    }
    await doc.destroy();
    expect(groupPages(pages).map((g) => [g.pageFrom, g.pageTo, g.cuil])).toEqual([
      [1, 2, A],
      [3, 3, B],
    ]);
  });

  it("selfCheck fails on a cut shifted by one page (decision 20)", async () => {
    const bytes = await pdfWithPages([`CUIL ${A}`, "continuacion", `CUIL ${B}`]);
    const [good, shifted] = await splitPdf(bytes, [
      { pageFrom: 1, pageTo: 2 },
      { pageFrom: 2, pageTo: 2 },
    ]);
    expect(await selfCheck(pdfjs, good, A, null)).toBe(true);
    expect(await selfCheck(pdfjs, shifted, A, null)).toBe(false);
  });

  it("selfCheck fails when the split bytes also show another person's CUIL", async () => {
    // A payslip joined to a summary sheet (two other CUILs) or to the next payslip.
    const bytes = await pdfWithPages([`CUIL ${A}`, `Resumen ${B} y 20-12345678-6`, `CUIL ${B}`]);
    const [withSummary, withNext, alone] = await splitPdf(bytes, [
      { pageFrom: 1, pageTo: 2 },
      { pageFrom: 1, pageTo: 3 },
      { pageFrom: 1, pageTo: 1 },
    ]);
    expect(await selfCheck(pdfjs, withSummary, A, null)).toBe(false);
    expect(await selfCheck(pdfjs, withNext, A, null)).toBe(false);
    expect(await selfCheck(pdfjs, alone, A, null)).toBe(true);
  });

  it("selfCheck without a CUIL (file number match) accepts only pages without CUILs", async () => {
    const bytes = await pdfWithPages(["Legajo 7", `CUIL ${B}`]);
    const [clean, other] = await splitPdf(bytes, [
      { pageFrom: 1, pageTo: 1 },
      { pageFrom: 1, pageTo: 2 },
    ]);
    expect(await selfCheck(pdfjs, clean, null, null)).toBe(true);
    expect(await selfCheck(pdfjs, other, null, null)).toBe(false);
  });
});
