/**
 * Analysis of the chosen source in the browser (decisions 6 to 18). Everything stays in memory:
 * nothing is written to localStorage or IndexedDB. pdf.js and fflate load on demand.
 */
import { MAX_ITEM_PAGES, MAX_SINGLE_PDF_BYTES, MAX_SINGLE_PDF_PAGES } from "@/lib/payslips/limits";
import { groupPages } from "@/lib/payslips/client/group-pages";
import { fileNameCuil, pageIdentifiers } from "@/lib/payslips/client/identifiers";
import { hasByteRange } from "@/lib/payslips/client/signature-detect";
import {
  PayslipClientError,
  type AmbiguityReason,
  type PageIdentifiers,
  type SourceKind,
} from "@/lib/payslips/client/types";
import type { PDFDocumentProxy } from "pdfjs-dist";

export type DraftItem = {
  key: string;
  /** Single PDF: page range in the source. */
  pageFrom: number | null;
  pageTo: number | null;
  /** ZIP / files: the PDF as it came (uploaded untouched, keeps its signature and SHA-256). */
  blob: Blob | null;
  entryName: string | null;
  sha256: string | null;
  cuil: string | null;
  fileNumber: number | null;
  source: "text" | "file_name";
  reason: AmbiguityReason | null;
};

export type Analysis = {
  sourceKind: SourceKind;
  sourceName: string;
  sourceSha256: string | null;
  sourcePages: number | null;
  sourceSigned: boolean;
  /** Single PDF bytes, kept for the split and the thumbnails. */
  bytes: Uint8Array | null;
  items: DraftItem[];
  ignored: string[];
  /** No page had text: probably scanned (decision 11). */
  noText: boolean;
};

export async function sha256Hex(data: Blob | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Options = {
  taxId: string | null;
  fileNumberLabels: string[] | null;
  onProgress: (done: number, total: number) => void;
};

async function pdfjs() {
  const mod = await import("@/lib/payslips/client/pdf-text");
  return { mod, lib: await mod.loadPdfJs() };
}

export async function analyzeSinglePdf(file: File, opts: Options): Promise<Analysis> {
  if (file.size > MAX_SINGLE_PDF_BYTES) throw new PayslipClientError("too_large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { mod, lib } = await pdfjs();
  const doc = await mod.openPdf(lib, bytes);
  try {
    if (doc.numPages > MAX_SINGLE_PDF_PAGES) throw new PayslipClientError("too_many_pages");
    const signed = hasByteRange(bytes) || (await mod.hasSignatureField(doc));
    const pages: PageIdentifiers[] = [];
    let withText = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const text = await mod.pageText(doc, n);
      if (text.spaced.trim()) withText += 1;
      pages.push(pageIdentifiers(text, opts.taxId, opts.fileNumberLabels));
      if (n % 20 === 0 || n === doc.numPages) opts.onProgress(n, doc.numPages);
    }
    const items = groupPages(pages).map((g, i) => ({
      key: `p${i}`,
      pageFrom: g.pageFrom,
      pageTo: g.pageTo,
      blob: null,
      entryName: null,
      sha256: null,
      cuil: g.cuil,
      fileNumber: g.fileNumber,
      source: "text" as const,
      reason: g.reason,
    }));
    return {
      sourceKind: "split_pdf",
      sourceName: file.name,
      sourceSha256: await sha256Hex(bytes),
      sourcePages: doc.numPages,
      sourceSigned: signed,
      bytes,
      items,
      ignored: [],
      noText: withText === 0,
    };
  } finally {
    await doc.destroy();
  }
}

/** One PDF per employee (ZIP entries or several chosen files): uploaded as they came. */
async function analyzeEntries(
  entries: { name: string; blob: Blob }[],
  kind: "zip" | "files",
  sourceName: string,
  sourceSha256: string | null,
  ignored: string[],
  opts: Options,
): Promise<Analysis> {
  const { mod, lib } = await pdfjs();
  const items: DraftItem[] = [];
  let withText = 0;
  for (const [i, entry] of entries.entries()) {
    const bytes = new Uint8Array(await entry.blob.arrayBuffer());
    const fromName = fileNameCuil(entry.name, opts.taxId);
    let cuils: string[] = [];
    let fileNumber: number | null = null;
    let reason: AmbiguityReason | null = null;
    try {
      const doc = await mod.openPdf(lib, bytes);
      try {
        if (doc.numPages > MAX_ITEM_PAGES) reason = "too_many_pages";
        for (let n = 1; n <= Math.min(doc.numPages, MAX_ITEM_PAGES); n++) {
          const text = await mod.pageText(doc, n);
          if (text.spaced.trim()) withText += 1;
          const ids = pageIdentifiers(text, opts.taxId, opts.fileNumberLabels);
          for (const c of ids.cuils) if (!cuils.includes(c)) cuils.push(c);
          fileNumber ??= ids.fileNumber;
        }
      } finally {
        await doc.destroy();
      }
    } catch {
      cuils = [];
    }
    if (!reason && cuils.length > 1 && !(fromName && cuils.includes(fromName))) {
      reason = "multiple_identifiers";
    }
    if (!reason && fromName && cuils.length > 0 && !cuils.includes(fromName)) reason = "conflict";
    const cuil = fromName ?? (cuils.length === 1 ? cuils[0] : null);
    items.push({
      key: `f${i}`,
      pageFrom: null,
      pageTo: null,
      blob: entry.blob,
      entryName: entry.name,
      sha256: await sha256Hex(bytes),
      cuil,
      fileNumber,
      source: fromName ? "file_name" : "text",
      reason,
    });
    opts.onProgress(i + 1, entries.length);
  }
  // The same CUIL in two files: both need a decision in the review.
  const seen = new Map<string, number>();
  for (const it of items) if (it.cuil) seen.set(it.cuil, (seen.get(it.cuil) ?? 0) + 1);
  for (const it of items) {
    if (!it.reason && it.cuil && (seen.get(it.cuil) ?? 0) > 1) it.reason = "repeated_identifier";
  }
  return {
    sourceKind: kind,
    sourceName,
    sourceSha256,
    sourcePages: null,
    sourceSigned: false,
    bytes: null,
    items,
    ignored,
    noText: entries.length > 0 && withText === 0,
  };
}

export async function analyzeZip(file: File, opts: Options): Promise<Analysis> {
  const { readZip } = await import("@/lib/payslips/client/zip");
  const { entries, ignored } = await readZip(file);
  return analyzeEntries(entries, "zip", file.name, await sha256Hex(file), ignored, opts);
}

export async function analyzeFiles(files: File[], opts: Options): Promise<Analysis> {
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
  const ignored = files.filter((f) => !/\.pdf$/i.test(f.name)).map((f) => f.name);
  return analyzeEntries(
    pdfs.map((f) => ({ name: f.name, blob: f })),
    "files",
    `${pdfs.length} PDF`,
    null,
    ignored,
    opts,
  );
}

/** Opens the local PDF for a thumbnail (decision 21). Caller destroys the document. */
export async function openLocalPdf(data: Blob | Uint8Array): Promise<PDFDocumentProxy> {
  const { mod, lib } = await pdfjs();
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
  return mod.openPdf(lib, bytes);
}

export async function renderPage(doc: PDFDocumentProxy, page: number, canvas: HTMLCanvasElement) {
  const { mod } = await pdfjs();
  await mod.renderThumbnail(doc, page, canvas);
}

/** Splits page ranges in the Web Worker (decision 9). */
export function createSplitter() {
  const worker = new Worker(new URL("@/lib/payslips/client/split.worker.ts", import.meta.url), {
    type: "module",
  });
  let seq = 0;
  const pending = new Map<number, { resolve: (b: Blob[]) => void; reject: (e: Error) => void }>();
  worker.onmessage = (event: MessageEvent<{ id: number; blobs?: Blob[]; error?: string }>) => {
    const p = pending.get(event.data.id);
    if (!p) return;
    pending.delete(event.data.id);
    if (event.data.blobs) p.resolve(event.data.blobs);
    else p.reject(new PayslipClientError((event.data.error ?? "unreadable") as "unreadable"));
  };
  return {
    split(bytes: Uint8Array, ranges: { pageFrom: number; pageTo: number }[]): Promise<Blob[]> {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        // A copy per call: the worker gets its own buffer.
        const copy = bytes.slice().buffer;
        worker.postMessage({ id, bytes: copy, ranges }, [copy]);
      });
    },
    close: () => worker.terminate(),
  };
}

export async function selfCheckBlob(blob: Blob, cuil: string | null, taxId: string | null) {
  const { mod, lib } = await pdfjs();
  return mod.selfCheck(lib, blob, cuil, taxId);
}
