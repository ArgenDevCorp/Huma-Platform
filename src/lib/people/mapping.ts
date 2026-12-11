/**
 * English DB values ↔ the Spanish values screens compare against today (design 3.3).
 * These Spanish strings are data/filter vocabulary, not UI copy: the screens translate them.
 */
import type {
  ContractType,
  DocumentType,
  EmergencyRelation,
  ExitType,
  Gender,
  LanguageCode,
  Lifecycle,
  WorkModality,
  WorkSchedule,
} from "./types";

export type LifecycleLabel = "Activo" | "En proceso de baja" | "Baja" | "Próximo ingreso";
export type ModalityLabel = "Presencial" | "Híbrido" | "Remoto";
export type ExitTypeLabel = "Renuncia" | "Desvinculación" | "Ingreso cancelado";
export type EmployeeGenderLabel = "Mujer" | "Hombre" | "No binario";

export const LIFECYCLE_LABEL: Record<Lifecycle, LifecycleLabel> = {
  active: "Activo",
  leaving: "En proceso de baja",
  exited: "Baja",
  upcoming: "Próximo ingreso",
};

export const MODALITY_LABEL: Record<WorkModality, ModalityLabel> = {
  on_site: "Presencial",
  hybrid: "Híbrido",
  remote: "Remoto",
};

export const EXIT_TYPE_LABEL: Record<ExitType, ExitTypeLabel> = {
  resignation: "Renuncia",
  termination: "Desvinculación",
  hire_cancelled: "Ingreso cancelado",
};

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  employee: "Relación de dependencia",
  contractor: "Monotributo – Contractor",
  fixed_term: "Plazo fijo",
  internship: "Pasantía",
  other: "Otro",
};

export const WORK_SCHEDULE_LABEL: Record<WorkSchedule, string> = {
  full_time: "Full time",
  part_time: "Part time",
};

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  dni: "DNI",
  passport: "Pasaporte",
  other: "Otro",
};

/** `Employee.gender` (sample-data vocabulary); other values have no label there. */
export const EMPLOYEE_GENDER_LABEL: Partial<Record<Gender, EmployeeGenderLabel>> = {
  female: "Mujer",
  male: "Hombre",
  non_binary: "No binario",
};

/** New-hire wizard vocabulary. `other` pairs with the free text in `gender_other`. */
export const WIZARD_GENDER_LABEL: Record<Gender, string> = {
  female: "Femenino",
  male: "Masculino",
  non_binary: "No binario",
  prefer_not_to_say: "Prefiero no decirlo",
  other: "Otro",
};

export const EMERGENCY_RELATION_LABEL: Record<EmergencyRelation, string> = {
  mother: "Madre",
  father: "Padre",
  partner: "Pareja",
  sibling: "Hermano/a",
  child: "Hijo/a",
  friend: "Amigo/a",
  other: "Otro",
};

export const LANGUAGE_LABEL: Record<LanguageCode, string> = {
  es: "Español",
  en: "Inglés",
  pt: "Portugués",
  fr: "Francés",
  de: "Alemán",
  it: "Italiano",
};

/** Builds the reverse lookup of a label table (label → DB value). */
function invert<K extends string, V extends string>(table: Partial<Record<K, V>>): Record<V, K> {
  const out = {} as Record<V, K>;
  for (const [k, v] of Object.entries(table) as [K, V][]) out[v] = k;
  return out;
}

const REVERSE = {
  lifecycle: invert(LIFECYCLE_LABEL),
  modality: invert(MODALITY_LABEL),
  exitType: invert(EXIT_TYPE_LABEL),
  contractType: invert(CONTRACT_TYPE_LABEL),
  workSchedule: invert(WORK_SCHEDULE_LABEL),
  documentType: invert(DOCUMENT_TYPE_LABEL),
  employeeGender: invert(EMPLOYEE_GENDER_LABEL),
  wizardGender: invert(WIZARD_GENDER_LABEL),
  relation: invert(EMERGENCY_RELATION_LABEL),
  language: invert(LANGUAGE_LABEL),
};

/** Label → DB value; `undefined` when the label is unknown (free text, "—", ""). */
export const fromLabel = {
  lifecycle: (v: string): Lifecycle | undefined => REVERSE.lifecycle[v as LifecycleLabel],
  modality: (v: string): WorkModality | undefined => REVERSE.modality[v as ModalityLabel],
  exitType: (v: string): ExitType | undefined => REVERSE.exitType[v as ExitTypeLabel],
  contractType: (v: string): ContractType | undefined => REVERSE.contractType[v],
  workSchedule: (v: string): WorkSchedule | undefined => REVERSE.workSchedule[v],
  documentType: (v: string): DocumentType | undefined => REVERSE.documentType[v],
  employeeGender: (v: string): Gender | undefined =>
    REVERSE.employeeGender[v as EmployeeGenderLabel],
  wizardGender: (v: string): Gender | undefined => REVERSE.wizardGender[v],
  relation: (v: string): EmergencyRelation | undefined => REVERSE.relation[v],
  language: (v: string): LanguageCode | undefined => REVERSE.language[v],
};

/** Display format of the DB file number: 7 → "LG-0007". */
export function formatFileNumber(n: number): string {
  return `LG-${String(n).padStart(4, "0")}`;
}

/** "LG-0007" → 7; null when the text is not a file number. */
export function parseFileNumber(value: string): number | null {
  const m = /^LG-(\d{1,9})$/i.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}
