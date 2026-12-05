import { describe, expect, it } from "vitest";
import { fillVariables, unsendableVariables, usedVariables } from "./variables";

describe("template variables", () => {
  it("lists used variables once, in order", () => {
    expect(usedVariables("Hola {{nombre}}", "{{empresa}} {{nombre}} {{ hora }}")).toEqual([
      "nombre",
      "empresa",
      "hora",
    ]);
  });

  it("flags variables the queue cannot fill", () => {
    expect(unsendableVariables("¡Feliz cumple, {{nombre}}!", "{{empresa}} {{puesto}}")).toEqual([]);
    expect(unsendableVariables("{{nombre_evento}}", "{{fecha}} {{firma_rrhh}} {{area}}")).toEqual([
      "nombre_evento",
      "fecha",
      "firma_rrhh",
    ]);
  });

  it("keeps placeholders without a value", () => {
    expect(fillVariables("Hola {{nombre}}, {{hora}}", { nombre: "Ana" })).toBe(
      "Hola Ana, {{hora}}",
    );
  });
});
