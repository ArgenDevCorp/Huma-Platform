/**
 * pdf.js wrapper (decisions 8, 9, 10 and 11). Mandatory options: `isEvalSupported: false`
 * (CVE-2024-4367), `enableXfa: false`, `disableFontFace: true`. The worker is served from the
 * app origin (Vite `?url` asset), never from a CDN. Imported only from the wizard, dynamically.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";
import { pageIdentifiers } from "./identifiers";
import { PayslipClientError, type PageText } from "./types";

type PdfJs = typeof import("pdfjs-dist");

let loader: Promise<PdfJs> | null = null;

/** Browser only: Vite drops this branch from the server build. */
export function loadPdfJs(): Promise<PdfJs> {
  if (import.meta.env.SSR) return Promise.reject(new PayslipClientError("unsupported_browser"));
  loader ??= (async () => {
    const [pdfjs, worker] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  })();
  return loader;
}

export const PDF_OPTIONS = {
  isEvalSupported: false,
  enableXfa: false,
  disableFontFace: true,
  useSystemFonts: false,
  stopAtErrors: false,
} as const;

/** Opens a PDF from bytes. A password-protected PDF throws `password`. */
export async function openPdf(pdfjs: PdfJs, bytes: Uint8Array): Promise<PDFDocumentProxy> {
  try {
    // pdf.js transfers the buffer: hand it a copy so the caller keeps its bytes.
    return await pdfjs.getDocument({ data: bytes.slice(), ...PDF_OPTIONS }).promise;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new PayslipClientError("password");
    }
    throw new PayslipClientError("unreadable");
  }
}

type TextItemLike = { str?: unknown };

/** Text of one page, joined with a space and without (decision 14). */
export async function pageText(doc: PDFDocumentProxy, pageNumber: number): Promise<PageText> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  const parts = (content.items as TextItemLike[])
    .map((i) => (typeof i.str === "string" ? i.str : ""))
    .filter((s) => s.length > 0);
  page.cleanup();
  return { spaced: parts.join(" "), joined: parts.join("") };
}

/** True when any page carries a signature field (decision 10). */
export async function hasSignatureField(doc: PDFDocumentProxy): Promise<boolean> {
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const annotations = (await page.getAnnotations()) as { fieldType?: unknown }[];
    if (annotations.some((a) => a.fieldType === "Sig")) return true;
  }
  return false;
}

/** Thumbnail on demand from the local file (decision 21), never from an uploaded one. */
export async function renderThumbnail(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  width = 420,
): Promise<void> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
}

/**
 * Autocheck before uploading (decision 20): the text of the bytes already split must contain
 * the same CUIL the item was matched with. Catches a cut shifted by one page.
 */
export async function textOfPdf(pdfjs: PdfJs, bytes: Uint8Array): Promise<PageText[]> {
  const doc = await openPdf(pdfjs, bytes);
  try {
    const pages: PageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) pages.push(await pageText(doc, n));
    return pages;
  } finally {
    await doc.destroy();
  }
}

/**
 * True when the split bytes still show `cuil` on some page and no other person's CUIL on any
 * page (decision 20). With `cuil` null (matched by file number without a CUIL) no CUIL at all
 * may appear. A group made by `groupPages` never mixes two CUILs, so another CUIL here means a
 * shifted cut or a join that pulled in someone else's page (for example a summary sheet).
 */
export async function selfCheck(
  pdfjs: PdfJs,
  blob: Blob,
  cuil: string | null,
  employerTaxId: string | null,
): Promise<boolean> {
  const pages = await textOfPdf(pdfjs, new Uint8Array(await blob.arrayBuffer()));
  const found = new Set(pages.flatMap((p) => pageIdentifiers(p, employerTaxId, null).cuils));
  if (cuil !== null && !found.has(cuil)) return false;
  return [...found].every((c) => c === cuil);
}
