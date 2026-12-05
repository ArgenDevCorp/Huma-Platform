import { describe, expect, it } from "vitest";
import { sanitizeFileName } from "./sanitize";

describe("sanitizeFileName", () => {
  it("keeps a normal name and forces the detected extension", () => {
    expect(sanitizeFileName("Contrato firmado.pdf", "pdf")).toBe("Contrato firmado.pdf");
    expect(sanitizeFileName("foto.PNG", "png")).toBe("foto.png");
    expect(sanitizeFileName("factura.exe", "pdf")).toBe("factura.pdf");
    expect(sanitizeFileName("sin extension", "pdf")).toBe("sin extension.pdf");
  });

  it("takes the part after the last slash or backslash", () => {
    expect(sanitizeFileName("../../etc/passwd.pdf", "pdf")).toBe("passwd.pdf");
    expect(sanitizeFileName("C:\\Users\\ana\\dni.jpg", "jpg")).toBe("dni.jpg");
  });

  it("drops controls and bidi overrides", () => {
    expect(sanitizeFileName("cv\u202Efdp.exe", "pdf")).toBe("cvfdp.pdf");
    expect(sanitizeFileName("a\u0000b\u200Fc\u2066.pdf", "pdf")).toBe("abc.pdf");
  });

  it("replaces reserved characters and percent", () => {
    expect(sanitizeFileName('a<b>c:"d|e?f*g%2e.pdf', "pdf")).toBe("a_b_c__d_e_f_g_2e.pdf");
  });

  it("collapses whitespace and trims spaces and dots", () => {
    expect(sanitizeFileName("  ..mi \t  archivo..  .pdf", "pdf")).toBe("mi archivo.pdf");
  });

  it("normalizes to NFC", () => {
    const decomposed = "Jose\u0301.pdf";
    expect(sanitizeFileName(decomposed, "pdf")).toBe("Jos\u00e9.pdf");
  });

  it("cuts the base to 120 characters", () => {
    const out = sanitizeFileName(`${"a".repeat(300)}.pdf`, "pdf");
    expect(out).toBe(`${"a".repeat(120)}.pdf`);
    const emoji = sanitizeFileName(`${"😀".repeat(130)}.pdf`, "pdf");
    expect(Array.from(emoji.replace(/\.pdf$/, ""))).toHaveLength(120);
  });

  it("falls back to 'documento' for an empty base", () => {
    expect(sanitizeFileName(".pdf", "pdf")).toBe("documento.pdf");
    expect(sanitizeFileName("...", "pdf")).toBe("documento.pdf");
    expect(sanitizeFileName("\u202E", "png")).toBe("documento.png");
  });
});
