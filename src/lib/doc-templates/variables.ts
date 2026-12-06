/**
 * Closed catalog of document variables (decision 10). Twin of
 * `private.doc_template_variable_class` in `20270103000100_doc_templates.sql`; both are compared
 * against the literal list of docs/B16-DESIGN.md by a vitest and a pgTAP test.
 */
import type { CustomField, DocContent } from "./types";

export type VariableClass = "basic" | "personal" | "sensitive";

export const DOC_VARIABLES = {
  basic: [
    "nombre",
    "apellido",
    "nombre_completo",
    "legajo",
    "puesto",
    "area",
    "ubicacion",
    "modalidad",
    "tipo_contrato",
    "jornada",
    "fecha_ingreso",
    "fecha_egreso",
    "antiguedad",
    "jefe",
    "mail_laboral",
    "empresa",
    "razon_social",
    "cuit_empresa",
    "fecha_hoy",
  ],
  personal: ["fecha_nacimiento", "nacionalidad", "mail_personal", "telefono"],
  sensitive: ["tipo_documento", "numero_documento", "cuil"],
} as const satisfies Record<VariableClass, readonly string[]>;

export type DocVariable = (typeof DOC_VARIABLES)[VariableClass][number];

/** Variables a company block may use (decision 33, allowlist). */
export const BLOCK_VARIABLES = ["empresa", "razon_social", "cuit_empresa"] as const;

export const CUSTOM_FIELD_KEY = /^campo_[a-z_]{1,34}$/;

export function variableClass(key: string): VariableClass | "custom" | "unknown" {
  for (const cls of ["basic", "personal", "sensitive"] as const) {
    if ((DOC_VARIABLES[cls] as readonly string[]).includes(key)) return cls;
  }
  return CUSTOM_FIELD_KEY.test(key) ? "custom" : "unknown";
}

// ASCII whitespace only: the database's `\s` matches at least these, so every key found here is
// also seen by `private.doc_template_vars` (never the other way around).
const VAR = /\{\{[ \t\n\r\f]*([a-z_]+)[ \t\n\r\f]*\}\}/g;

/** Keys written literally as `{{key}}` (entities never count, like the database). */
export function variablesIn(text: string): string[] {
  return [...new Set([...text.matchAll(VAR)].map((m) => m[1]))].sort();
}

export type TemplateClassification = {
  usesSensitive: boolean;
  unknown: string[];
  /** Non-basic variables in a title (decision 7). */
  restrictedInTitle: string[];
  undeclared: string[];
  used: string[];
};

/** Same checks as `private.doc_template_check_text`, for the editor and the server. */
export function classifyTemplate(
  contents: readonly DocContent[],
  customFields: readonly CustomField[],
): TemplateClassification {
  const declared = new Set(customFields.map((f) => f.key));
  const used = new Set<string>();
  const unknown = new Set<string>();
  const restricted = new Set<string>();
  const undeclared = new Set<string>();
  let usesSensitive = false;
  for (const c of contents) {
    for (const k of variablesIn(c.title)) {
      used.add(k);
      const cls = variableClass(k);
      if (cls === "unknown") unknown.add(k);
      else if (cls !== "basic") restricted.add(k);
      if (cls === "sensitive") usesSensitive = true;
    }
    for (const k of variablesIn(c.body)) {
      used.add(k);
      const cls = variableClass(k);
      if (cls === "unknown") unknown.add(k);
      if (cls === "custom" && !declared.has(k)) undeclared.add(k);
      if (cls === "sensitive") usesSensitive = true;
    }
  }
  return {
    usesSensitive,
    unknown: [...unknown].sort(),
    restrictedInTitle: [...restricted].sort(),
    undeclared: [...undeclared].sort(),
    used: [...used].sort(),
  };
}
