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
});
