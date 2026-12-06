import { strToU8, zipSync } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { groupPages, joinGroups } from "./group-pages";
import { fileNameCuil, findFileNumber, pageIdentifiers } from "./identifiers";
import { hasByteRange } from "./signature-detect";
import { splitPdf } from "./split";
import { PayslipClientError, type PageIdentifiers } from "./types";
import { isSkippedEntry, readZip } from "./zip";

const A = "20123456786";
const B = "27012345688";
const C = "20045678904";

const p = (cuils: string[], fileNumber: number | null = null): PageIdentifiers => ({
  cuils,
  fileNumber,
});

async function pdfWithPages(texts: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of texts) {
    const page = doc.addPage([400, 200]);
    page.drawText(text, { x: 20, y: 100, size: 12, font });
  }
  return doc.save();
}

describe("groupPages (decision 18)", () => {
  it("joins consecutive pages with the same CUIL and continuation sheets", () => {
    const groups = groupPages([p([A]), p([A]), p([]), p([B]), p([C])]);
    expect(groups).toEqual([
      { pageFrom: 1, pageTo: 3, cuil: A, fileNumber: null, reason: null },
      { pageFrom: 4, pageTo: 4, cuil: B, fileNumber: null, reason: null },
      { pageFrom: 5, pageTo: 5, cuil: C, fileNumber: null, reason: null },
    ]);
  });

  it("keeps a first page without CUIL as unassigned", () => {
    const [first] = groupPages([p([]), p([A])]);
    expect(first).toMatchObject({ pageFrom: 1, pageTo: 1, cuil: null, reason: null });
  });

  it("marks summary sheets with two CUILs as ambiguous", () => {
    const groups = groupPages([p([A]), p([A, B]), p([C])]);
    expect(groups[1]).toMatchObject({ pageFrom: 2, reason: "multiple_identifiers", cuil: null });
  });

  it("marks the same CUIL in non consecutive runs as repeated", () => {
    const groups = groupPages([p([A]), p([B]), p([A])]);
    expect(groups.filter((g) => g.reason === "repeated_identifier")).toHaveLength(2);
  });

  it("marks more than 10 pages as too many", () => {
    const groups = groupPages([p([A]), ...Array.from({ length: 10 }, () => p([]))]);
    expect(groups[0].reason).toBe("too_many_pages");
  });

  it("joins two groups and keeps the shared CUIL", () => {
    const joined = joinGroups(
      { pageFrom: 3, pageTo: 3, cuil: null, fileNumber: null, reason: null },
      { pageFrom: 1, pageTo: 2, cuil: A, fileNumber: 7, reason: null },
    );
    expect(joined).toEqual({ pageFrom: 1, pageTo: 3, cuil: A, fileNumber: 7, reason: null });
  });

  it("joining a page with several CUILs stays ambiguous (summary sheet)", () => {
    const joined = joinGroups(
      { pageFrom: 1, pageTo: 1, cuil: A, fileNumber: null, reason: null },
      { pageFrom: 2, pageTo: 2, cuil: null, fileNumber: null, reason: "multiple_identifiers" },
    );
    expect(joined.reason).toBe("multiple_identifiers");
    expect(joined.cuil).toBeNull();
  });
});

describe("identifiers", () => {
  it("uses the joined text only when the spaced one has no CUIL", () => {
    const split = { spaced: "CUIL 20-1234 5678-6", joined: "CUIL20-12345678-6" };
    expect(pageIdentifiers(split, null, null).cuils).toEqual([A]);
  });

  it("never counts the employer CUIT", () => {
    const page = { spaced: `CUIT 20-12345678-6 CUIL ${B}`, joined: "" };
    expect(pageIdentifiers(page, A, null).cuils).toEqual([B]);
  });

  it("finds file numbers after the configured labels", () => {
    expect(findFileNumber("Nombre X  Legajo: 0042  Cat", ["Legajo"])).toBe(42);
    expect(findFileNumber("Nro. Legajo 77", ["Nro. Legajo"])).toBe(77);
    expect(findFileNumber("sin nada", ["Legajo"])).toBeNull();
  });

  it("reads a CUIL from a file name", () => {
    expect(fileNameCuil("recibos/20-12345678-6_PEREZ.pdf", null)).toBe(A);
    expect(fileNameCuil("recibo.pdf", null)).toBeNull();
  });
});

describe("zip (decision 13)", () => {
  it("returns PDF entries and lists the ignored ones", async () => {
    const zip = zipSync({
      "a.pdf": strToU8("%PDF-1.4 a"),
      "__MACOSX/._a.pdf": strToU8("x"),
      ".hidden.pdf": strToU8("x"),
      "inner.zip": strToU8("x"),
      "notes.txt": strToU8("x"),
    });
    const { entries, ignored } = await readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(["a.pdf"]);
    expect(ignored.sort()).toEqual([".hidden.pdf", "__MACOSX/._a.pdf", "inner.zip", "notes.txt"]);
    expect(await entries[0].blob.text()).toBe("%PDF-1.4 a");
  });

  it("stops an entry that grows past the limit, whatever it declares", async () => {
    const zip = zipSync({ "big.pdf": new Uint8Array(5000) }, { level: 9 });
    await expect(
      readZip(zip, { maxZipBytes: 1e9, maxEntries: 10, maxEntryBytes: 1000, maxTotalBytes: 1e9 }),
    ).rejects.toMatchObject({ code: "entry_too_large" });
  });

  it("stops at the total uncompressed limit and the entry count", async () => {
    const files = Object.fromEntries(
      Array.from({ length: 5 }, (_, i) => [`${i}.pdf`, new Uint8Array(800)]),
    );
    const zip = zipSync(files);
    await expect(
      readZip(zip, { maxZipBytes: 1e9, maxEntries: 10, maxEntryBytes: 1000, maxTotalBytes: 2000 }),
    ).rejects.toMatchObject({ code: "zip_too_large" });
    await expect(
      readZip(zip, { maxZipBytes: 1e9, maxEntries: 3, maxEntryBytes: 1000, maxTotalBytes: 1e9 }),
    ).rejects.toMatchObject({ code: "too_many_entries" });
  });

  it("skips folders and non PDF names", () => {
    expect(isSkippedEntry("dir/")).toBe(true);
    expect(isSkippedEntry("dir/x.PDF")).toBe(false);
  });
});

describe("split", () => {
  it("splits page ranges into separate PDFs", async () => {
    const bytes = await pdfWithPages(["one", "two", "three"]);
    const blobs = await splitPdf(bytes, [
      { pageFrom: 1, pageTo: 2 },
      { pageFrom: 3, pageTo: 3 },
    ]);
    const counts = await Promise.all(
      blobs.map(async (b) => (await PDFDocument.load(await b.arrayBuffer())).getPageCount()),
    );
    expect(counts).toEqual([2, 1]);
  });

  it("rejects ranges outside the document", async () => {
    const bytes = await pdfWithPages(["one"]);
    await expect(splitPdf(bytes, [{ pageFrom: 1, pageTo: 2 }])).rejects.toBeInstanceOf(
      PayslipClientError,
    );
  });

  it("detects /ByteRange in a signed PDF", async () => {
    const plain = await pdfWithPages(["one"]);
    expect(hasByteRange(plain)).toBe(false);
    const signed = new Uint8Array([...plain, ...new TextEncoder().encode("/ByteRange [0 1 2 3]")]);
    expect(hasByteRange(signed)).toBe(true);
  });
});
