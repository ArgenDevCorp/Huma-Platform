/**
 * Agreement templates of v1 (decision 22). A company creates its agreement from a template and
 * the copy lives in the database (editable). Nothing unverified is invented: what is not
 * verified starts equal to the LCT (the legal minimum) and is marked `needsReview`.
 */
import type { AgreementRules, LaborAgreementKind } from "./types";

export type TemplateDay = {
  /** 'MM-DD' proposed every year (the actual date is confirmed by HR: they move by agreement). */
  monthDay: string;
  name: string;
  kind: "holiday" | "non_working";
  note: string | null;
};

export type AgreementTemplate = {
  key: string;
  kind: LaborAgreementKind;
  name: string;
  code: string | null;
  rules: AgreementRules;
  days: TemplateDay[];
  sources: string[];
  needsReview: boolean;
  notes: string;
};

/** LCT rules (also the seed of private.seed_default_labor_agreement). */
export const LCT_RULES: AgreementRules = {
  tiers: [
    { minYears: 0, days: 14, unit: "calendar" },
    { minYears: 5, days: 21, unit: "calendar" },
    { minYears: 10, days: 28, unit: "calendar" },
    { minYears: 20, days: 35, unit: "calendar" },
  ],
  seniorityCutoff: "12-31",
  proportionalDivisor: 20,
  startRule: "monday",
  noticeDays: 30,
  windowStart: "10-01",
  windowEnd: "04-30",
  minFractionDays: 7,
  expires: true,
  expiryMonthDay: "05-31",
  carryoverMaxRatio: 0.3333,
  businessWeekdays: [1, 2, 3, 4, 5],
  nonWorkingDaysOff: null,
};

const LCT_SOURCES = [
  "https://servicios.infoleg.gob.ar/infolegInternet/anexos/25000-29999/25552/texact.htm",
  "https://www.boletinoficial.gob.ar/detalleAviso/primera/339128/20260306",
];

export const AGREEMENT_TEMPLATES: readonly AgreementTemplate[] = [
  {
    key: "ar_lct",
    kind: "law",
    name: "Ley de Contrato de Trabajo (régimen general)",
    code: "LCT",
    rules: LCT_RULES,
    days: [],
    sources: LCT_SOURCES,
    needsReview: false,
    notes: "LCT arts. 150 a 157 y 164; art. 154 según Ley 27.802.",
  },
  {
    key: "ar_cct_130_75",
    kind: "cct",
    name: "Empleados de Comercio (CCT 130/75)",
    code: "130/75",
    rules: LCT_RULES,
    days: [
      {
        monthDay: "09-26",
        name: "Día del Empleado de Comercio",
        kind: "holiday",
        note: "Ley 26.541. Se traslada por acuerdo: en 2026 fue el lunes 28/9.",
      },
    ],
    sources: [
      "https://estudiovilaplana.com.ar/empleados-de-comercio-servicios/",
      "https://www.iprofesional.com/impuestos/463486-dia-empleado-comercio-pasa-lunes-28-septiembre",
    ],
    needsReview: true,
    notes: "Escala igual a la LCT según fuentes secundarias: a revisar.",
  },
  {
    key: "ar_cct_18_75",
    kind: "cct",
    name: "Bancarios (CCT 18/75)",
    code: "18/75",
    rules: {
      ...LCT_RULES,
      tiers: [
        { minYears: 0, days: 14, unit: "calendar" },
        { minYears: 5, days: 21, unit: "calendar" },
        { minYears: 10, days: 28, unit: "calendar" },
        { minYears: 15, days: 25, unit: "business" },
        { minYears: 20, days: 35, unit: "calendar" },
      ],
      nonWorkingDaysOff: true,
    },
    days: [
      {
        monthDay: "11-06",
        name: "Día del Bancario",
        kind: "holiday",
        note: "Art. 50, con régimen de feriado.",
      },
    ],
    sources: ["https://labancaria.org/wp-content/uploads/2023/07/1875.pdf"],
    needsReview: true,
    notes:
      "Verificado solo el tramo de 15 a 20 años (art. 48 d: 25 días hábiles); el resto toma la LCT. No laborables libres (LCT art. 167).",
  },
  {
    key: "ar_cct_260_75",
    kind: "cct",
    name: "Metalúrgicos UOM (CCT 260/75)",
    code: "260/75",
    rules: LCT_RULES,
    days: [
      {
        monthDay: "09-07",
        name: "Día del Trabajador Metalúrgico",
        kind: "holiday",
        note: "Art. 41.",
      },
    ],
    sources: ["https://www.santafe.gov.ar/index.php/web/content/download/74492/361755/file/CCT"],
    needsReview: true,
    notes: "En el texto leído no hay cláusula de vacaciones: toma la LCT.",
  },
  {
    key: "company_custom",
    kind: "company",
    name: "Política propia",
    code: null,
    rules: LCT_RULES,
    days: [],
    sources: [],
    needsReview: false,
    notes: "Arranca igual a la LCT.",
  },
];

export function findTemplate(key: string): AgreementTemplate | undefined {
  return AGREEMENT_TEMPLATES.find((t) => t.key === key);
}
