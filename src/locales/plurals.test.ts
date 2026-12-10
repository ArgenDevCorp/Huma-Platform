import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";

// Counters of the generate-document dialog: singular with one person, plural otherwise.
describe("docGeneration plurals", () => {
  it("uses the singular form for count 1 in Spanish and English", () => {
    expect(translate("docGeneration.precheckOk", { count: 1 }, "es")).toBe(
      "Todo listo para 1 persona.",
    );
    expect(translate("docGeneration.precheckOk", { count: 3 }, "es")).toBe(
      "Todo listo para 3 personas.",
    );
    expect(translate("docGeneration.selected", { count: 1 }, "es")).toBe("1 seleccionada");
    expect(translate("docGeneration.csvLoaded", { count: 1 }, "en")).toBe("CSV loaded: 1 person.");
    expect(translate("docGeneration.csvErrors", { count: 1, row: 2, reason: "x" }, "es")).toBe(
      "El CSV tiene 1 error (fila 2: x).",
    );
    expect(translate("docGeneration.generated", { count: 1 }, "es")).toBe(
      "Documento generado (1 página).",
    );
  });
});
