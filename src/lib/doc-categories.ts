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

// ---------------------------------------------------------------------------
// B3: categories are stored in Postgres as English slugs (design 1.2, 4.5).
// ---------------------------------------------------------------------------

export const DOC_CATEGORY_SLUGS = [
  "personal",
  "employment",
  "compensation",
  "payslips",
  "leave",
  "training",
  "evaluations",
  "benefits",
  "offboarding",
  "other",
] as const;

export type DocCategorySlug = (typeof DOC_CATEGORY_SLUGS)[number];

export function isDocCategorySlug(value: unknown): value is DocCategorySlug {
  return typeof value === "string" && (DOC_CATEGORY_SLUGS as readonly string[]).includes(value);
}

/** Spanish stored name (today's value) → slug; null for custom folder names. */
export function slugFromCategory(spanishName: string): DocCategorySlug | null {
  const slug = DOC_CATEGORY_FOLDER[spanishName];
  return isDocCategorySlug(slug) ? slug : null;
}

/** Slug → Spanish stored name, for components that still list `DOC_CATEGORIES`. */
export function categoryFromSlug(slug: DocCategorySlug): DocCategory {
  const name = DOC_CATEGORIES.find((c) => DOC_CATEGORY_FOLDER[c] === slug);
  return name ?? "Otros";
}

/** Display label for a slug in the active language. */
export function docCategoryLabelBySlug(slug: DocCategorySlug, t: (key: string) => string): string {
  return t(`records.categories.${slug}`);
}
