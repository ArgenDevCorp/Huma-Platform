/**
 * Splits a single PDF into one Blob per payslip with pdf-lib (decision 9). Runs inside
 * `split.worker.ts` in the wizard; the function itself is plain enough to test in node.
 */
import { PDFDocument } from "pdf-lib";
import { PayslipClientError } from "./types";

export type PageRange = { pageFrom: number; pageTo: number };

export async function splitPdf(
  bytes: Uint8Array | ArrayBuffer,
  ranges: readonly PageRange[],
): Promise<Blob[]> {
  let source: PDFDocument;
  try {
    source = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (error instanceof Error && /encrypt/i.test(error.message)) {
      throw new PayslipClientError("encrypted");
    }
    throw new PayslipClientError("unreadable");
  }
  const count = source.getPageCount();
  const out: Blob[] = [];
  for (const range of ranges) {
    if (range.pageFrom < 1 || range.pageTo > count || range.pageTo < range.pageFrom) {
      throw new PayslipClientError("unreadable");
    }
    const doc = await PDFDocument.create({ updateMetadata: false });
    const indices = Array.from(
      { length: range.pageTo - range.pageFrom + 1 },
      (_, i) => range.pageFrom - 1 + i,
    );
    for (const page of await doc.copyPages(source, indices)) doc.addPage(page);
    const saved = await doc.save();
    out.push(new Blob([saved as BlobPart], { type: "application/pdf" }));
  }
  return out;
}
