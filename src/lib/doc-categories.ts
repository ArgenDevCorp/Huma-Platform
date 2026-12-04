// Document categories — the same ones Records uses.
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
  "Documentación Laboral": "employment",
  Compensaciones: "compensation",
  "Recibos de Sueldo": "payslips",
  "Licencias y Ausencias": "leave",
  "Formación y Desarrollo": "training",
  "Evaluaciones de Desempeño": "evaluations",
  Beneficios: "benefits",
  Offboarding: "offboarding",
  Otros: "other",
};

/** i18n keys for the category labels. The stored value stays the Spanish name above. */
export const DOC_CATEGORY_LABEL_KEY: Record<DocCategory, string> = {
  "Documentación Personal": "records.categories.personal",
  "Documentación Laboral": "records.categories.employment",
  Compensaciones: "records.categories.compensation",
  "Recibos de Sueldo": "records.categories.payslips",
  "Licencias y Ausencias": "records.categories.leave",
  "Formación y Desarrollo": "records.categories.training",
  "Evaluaciones de Desempeño": "records.categories.evaluations",
  Beneficios: "records.categories.benefits",
  Offboarding: "records.categories.offboarding",
  Otros: "records.categories.other",
};

/** Display label for a category; custom folder names are returned as they are. */
export function docCategoryLabel(category: string, t: (key: string) => string): string {
  const key = (DOC_CATEGORY_LABEL_KEY as Record<string, string>)[category];
  return key ? t(key) : category;
}
