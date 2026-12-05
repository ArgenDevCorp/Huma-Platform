import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES } from "@/lib/files/limits";
import { detectFileType } from "./magic-bytes";

const enc = new TextEncoder();
const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? Array.from(enc.encode(p)) : p)));

/** Minimal stored-method ZIP writer (no compression, CRC left at 0: the sniffer ignores it). */
function zip(entries: { name: string; data?: string; flags?: number }[], comment = ""): Uint8Array {
  const out: number[] = [];
  const central: number[] = [];
  const u16 = (arr: number[], v: number) => arr.push(v & 0xff, (v >> 8) & 0xff);
  const u32 = (arr: number[], v: number) =>
    arr.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
  for (const e of entries) {
    const name = Array.from(enc.encode(e.name));
    const data = Array.from(enc.encode(e.data ?? "x"));
    const offset = out.length;
    u32(out, 0x04034b50);
    u16(out, 20);
    u16(out, e.flags ?? 0);
    u16(out, 0);
    u16(out, 0);
    u16(out, 0);
    u32(out, 0);
    u32(out, data.length);
    u32(out, data.length);
    u16(out, name.length);
    u16(out, 0);
    out.push(...name, ...data);

    u32(central, 0x02014b50);
    u16(central, 20);
    u16(central, 20);
    u16(central, e.flags ?? 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, data.length);
    u32(central, data.length);
    u16(central, name.length);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, offset);
    central.push(...name);
  }
  const cdOffset = out.length;
  out.push(...central);
  const c = Array.from(enc.encode(comment));
  u32(out, 0x06054b50);
  u16(out, 0);
  u16(out, 0);
  u16(out, entries.length);
  u16(out, entries.length);
  u32(out, central.length);
  u32(out, cdOffset);
  u16(out, c.length);
  out.push(...c);
  return new Uint8Array(out);
}

const DOCX = [{ name: "[Content_Types].xml" }, { name: "word/document.xml" }];
const XLSX = [{ name: "[Content_Types].xml" }, { name: "xl/workbook.xml" }];

const samples = {
  pdf: bytes("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n%%EOF"),
  png: bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], "IHDR"),
  jpeg: bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16], "JFIF"),
  webp: bytes("RIFF", [36, 0, 0, 0], "WEBPVP8 "),
  docx: zip(DOCX),
  xlsx: zip(XLSX, "made by a test"),
};

describe("detectFileType", () => {
  it.each([
    ["pdf", "contrato.pdf", "application/pdf"],
    ["png", "foto.PNG", "image/png"],
    ["jpeg", "dni.jpg", "image/jpeg"],
    ["webp", "dni.webp", "image/webp"],
    ["docx", "cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["xlsx", "horas.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ] as const)("accepts a minimal %s", (type, name, mime) => {
    expect(detectFileType(samples[type], name)).toMatchObject({ ok: true, type, mime });
  });

  it("keeps the user's spelling of a valid extension", () => {
    expect(detectFileType(samples.jpeg, "a.jpeg")).toMatchObject({ ok: true, ext: "jpeg" });
    expect(detectFileType(samples.jpeg, "a.JPG")).toMatchObject({ ok: true, ext: "jpg" });
  });

  it("rejects HTML renamed to .pdf", () => {
    const html = bytes("<!doctype html><script>alert(1)</script>");
    expect(detectFileType(html, "factura.pdf")).toEqual({ ok: false, code: "unsupported_type" });
  });

  it("rejects SVG, XML, GIF and text", () => {
    for (const [content, name] of [
      ['<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', "a.svg"],
      ['<?xml version="1.0"?><a/>', "a.xml"],
      ["GIF89a....", "a.gif"],
      ["hola", "a.txt"],
    ]) {
      expect(detectFileType(bytes(content), name)).toEqual({
        ok: false,
        code: "unsupported_type",
      });
    }
  });

  it("rejects OLE (.doc/.xls) and executables", () => {
    const ole = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(detectFileType(ole, "a.doc")).toEqual({ ok: false, code: "unsupported_type" });
    expect(detectFileType(bytes("MZ\x90\x00"), "a.pdf")).toEqual({
      ok: false,
      code: "unsupported_type",
    });
  });

  it("rejects a PDF renamed to .png (type_mismatch)", () => {
    expect(detectFileType(samples.pdf, "foto.png")).toEqual({ ok: false, code: "type_mismatch" });
    expect(detectFileType(samples.pdf, "sin-extension")).toEqual({
      ok: false,
      code: "type_mismatch",
    });
    expect(detectFileType(samples.docx, "cv.xlsx")).toEqual({ ok: false, code: "type_mismatch" });
  });

  it("rejects macro documents (vbaProject.bin)", () => {
    const docm = zip([...DOCX, { name: "word/vbaProject.bin" }]);
    expect(detectFileType(docm, "cv.docx")).toEqual({ ok: false, code: "unsupported_type" });
  });

  it("rejects encrypted entries", () => {
    const enc = zip([{ name: "[Content_Types].xml" }, { name: "word/document.xml", flags: 1 }]);
    expect(detectFileType(enc, "cv.docx")).toEqual({ ok: false, code: "unsupported_type" });
  });

  it("rejects a zip without [Content_Types].xml or with both parts", () => {
    expect(detectFileType(zip([{ name: "word/document.xml" }]), "a.docx")).toEqual({
      ok: false,
      code: "unsupported_type",
    });
    expect(detectFileType(zip([...DOCX, { name: "xl/workbook.xml" }]), "a.docx")).toEqual({
      ok: false,
      code: "unsupported_type",
    });
  });

  it("rejects a truncated zip and trailing garbage", () => {
    const full = samples.docx;
    expect(detectFileType(full.subarray(0, full.length - 5), "a.docx")).toEqual({
      ok: false,
      code: "unsupported_type",
    });
    const padded = new Uint8Array(full.length + 3);
    padded.set(full);
    expect(detectFileType(padded, "a.docx")).toEqual({ ok: false, code: "unsupported_type" });
  });

  it("rejects an empty file and one over the limit", () => {
    expect(detectFileType(new Uint8Array(0), "a.pdf")).toEqual({ ok: false, code: "empty" });
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(samples.pdf);
    expect(detectFileType(big, "a.pdf")).toEqual({ ok: false, code: "too_large" });
  });
});
