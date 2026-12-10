import { describe, expect, it } from "vitest";
import { parsePostingDescription } from "./posting-format";

describe("parsePostingDescription", () => {
  it("splits headings, paragraphs and lists", () => {
    expect(
      parsePostingDescription(
        "Sobre el puesto\nVas a liderar el pronóstico.\n\nResponsabilidades\n- Construir el plan\n- Coordinar con Compras",
      ),
    ).toEqual([
      { type: "heading", text: "Sobre el puesto" },
      { type: "paragraph", text: "Vas a liderar el pronóstico." },
      { type: "heading", text: "Responsabilidades" },
      { type: "list", items: ["Construir el plan", "Coordinar con Compras"] },
    ]);
  });

  it("keeps a single line as a paragraph and ignores empty input", () => {
    expect(parsePostingDescription("Un solo renglón")).toEqual([
      { type: "paragraph", text: "Un solo renglón" },
    ]);
    expect(parsePostingDescription(null)).toEqual([]);
    expect(parsePostingDescription("\r\n\r\n")).toEqual([]);
  });

  it("does not interpret markup", () => {
    expect(parsePostingDescription("<b>hola</b>.")).toEqual([
      { type: "paragraph", text: "<b>hola</b>." },
    ]);
  });

  it("does not turn wrapped sentences into headings", () => {
    const wrapped = "Buscamos una persona proactiva\ncon experiencia en ventas.";
    expect(parsePostingDescription(wrapped)).toEqual([{ type: "paragraph", text: wrapped }]);
    const schedule = "Lunes a viernes de 9 a 18\nModalidad híbrida.";
    expect(parsePostingDescription(schedule)).toEqual([{ type: "paragraph", text: schedule }]);
  });

  it("treats a line ending in a colon as a heading", () => {
    expect(parsePostingDescription("Qué ofrecemos:\nObra social y home office.")[0]).toEqual({
      type: "heading",
      text: "Qué ofrecemos:",
    });
  });
});
