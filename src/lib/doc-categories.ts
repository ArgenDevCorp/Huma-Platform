// Categorías de documentación — mismas que usa Legajos.
export const DOC_CATEGORIES = [
  "Documentación Personal",
  "Documentación Laboral",
  "Compensaciones",
  "Recibos de Sueldo",
  "Licencias y Ausencias",
  "Formación y Desarrollo",
  "Evaluaciones de Desempeño",
  "Beneficios",
  "Offboarding",
  "Otros",
] as const;

export type DocCategory = (typeof DOC_CATEGORIES)[number];

export const DOC_CATEGORY_FOLDER: Record<string, string> = {
  "Documentación Personal": "personal",
  "Documentación Laboral": "laboral",
  "Compensaciones": "compensaciones",
  "Recibos de Sueldo": "recibos",
  "Licencias y Ausencias": "licencias",
  "Formación y Desarrollo": "formacion",
  "Evaluaciones de Desempeño": "evaluaciones",
  "Beneficios": "beneficios",
  "Offboarding": "offboarding",
  "Otros": "otros",
};
