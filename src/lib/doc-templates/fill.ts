/**
 * Variable values of one employee (decisions 10, 13 and 15). Pure. Only the keys of the
 * enabled classes are built: without `includeSensitive` the map has no DNI nor CUIL, so the
 * engine cannot print them even if a template asks for them.
 */
import type { CustomField, DocLocale } from "./types";
import type { FieldValues } from "./schemas";

export type EmployeeDocData = {
  firstName: string;
  lastName: string;
  fullName: string;
  fileNumber: number | string | null;
  position: string | null;
  department: string | null;
  location: string | null;
  modality: string | null;
  contractType: string | null;
  workSchedule: string | null;
  hireDate: string | null;
  exitDate: string | null;
  managerName: string | null;
  workEmail: string | null;
  birthDate: string | null;
  personalEmail: string | null;
  nationality?: string | null;
  phone?: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
  cuil?: string | null;
};

export type OrgDocData = { displayName: string; legalName: string | null; taxId: string | null };

export type FillLabels = {
  /** Enum labels by value (`modality`, `contractType`, `workSchedule`, `documentType`). */
  values: Record<
    "modality" | "contractType" | "workSchedule" | "documentType",
    Record<string, string>
  >;
  /** "{n} años" / "1 año" / "{n} meses" / "1 mes". */
  seniority: { yearOne: string; yearOther: string; monthOne: string; monthOther: string };
};

export type BuildOptions = {
  locale: DocLocale;
  /** Organization's today (yyyy-mm-dd, in its time zone). */
  today: string;
  labels: FillLabels;
  includePersonal: boolean;
  includeSensitive: boolean;
  fields?: readonly CustomField[];
  fieldValues?: FieldValues;
};

const intlLocale = (l: DocLocale) => (l === "en" ? "en-US" : "es-AR");

/** "2026-12-05" → "5 de diciembre de 2026" / "December 5, 2026". */
export function formatLongDate(iso: string | null | undefined, locale: DocLocale): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/** 11 digits → XX-XXXXXXXX-X; anything else is returned trimmed. */
export function formatCuil(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length !== 11) return (raw ?? "").trim();
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
}

/** Whole months between two yyyy-mm-dd dates (0 when `to` is before `from`). */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = to.slice(0, 10).split("-").map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}

export function formatSeniority(
  hireDate: string | null,
  until: string,
  labels: FillLabels["seniority"],
): string {
  if (!hireDate) return "";
  const months = monthsBetween(hireDate, until);
  if (months >= 12) {
    const years = Math.floor(months / 12);
    return (years === 1 ? labels.yearOne : labels.yearOther).replace("{n}", String(years));
  }
  return (months === 1 ? labels.monthOne : labels.monthOther).replace("{n}", String(months));
}

export function formatMoney(value: number, currency: string, locale: DocLocale): string {
  try {
    return new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatNumber(value: number, locale: DocLocale): string {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 4 }).format(value);
}

const s = (v: string | number | null | undefined) =>
  v === null || v === undefined ? "" : String(v).trim();

export function buildVariableValues(
  data: EmployeeDocData,
  org: OrgDocData,
  opts: BuildOptions,
): Record<string, string> {
  const { locale, labels } = opts;
  const label = (group: keyof FillLabels["values"], v: string | null | undefined) =>
    v ? (labels.values[group][v] ?? v) : "";
  const until = data.exitDate && data.exitDate < opts.today ? data.exitDate : opts.today;
  const values: Record<string, string> = {
    nombre: s(data.firstName),
    apellido: s(data.lastName),
    nombre_completo: s(data.fullName) || `${s(data.firstName)} ${s(data.lastName)}`.trim(),
    legajo: s(data.fileNumber),
    puesto: s(data.position),
    area: s(data.department),
    ubicacion: s(data.location),
    modalidad: label("modality", data.modality),
    tipo_contrato: label("contractType", data.contractType),
    jornada: label("workSchedule", data.workSchedule),
    fecha_ingreso: formatLongDate(data.hireDate, locale),
    fecha_egreso: formatLongDate(data.exitDate, locale),
    antiguedad: formatSeniority(data.hireDate, until, labels.seniority),
    jefe: s(data.managerName),
    mail_laboral: s(data.workEmail),
    empresa: s(org.displayName),
    razon_social: s(org.legalName) || s(org.displayName),
    cuit_empresa: formatCuil(org.taxId),
    fecha_hoy: formatLongDate(opts.today, locale),
  };
  if (opts.includePersonal) {
    values.fecha_nacimiento = formatLongDate(data.birthDate, locale);
    values.nacionalidad = s(data.nationality);
    values.mail_personal = s(data.personalEmail);
    values.telefono = s(data.phone);
  }
  if (opts.includeSensitive) {
    values.tipo_documento = label("documentType", data.documentType);
    values.numero_documento = s(data.documentNumber);
    values.cuil = formatCuil(data.cuil);
  }
  for (const f of opts.fields ?? []) {
    const raw = opts.fieldValues?.[f.key];
    if (raw === undefined || raw === "") {
      values[f.key] = "";
    } else if (f.type === "money" && typeof raw === "number") {
      values[f.key] = formatMoney(raw, f.currency ?? "ARS", locale);
    } else if (f.type === "number" && typeof raw === "number") {
      values[f.key] = formatNumber(raw, locale);
    } else if (f.type === "date" && typeof raw === "string") {
      values[f.key] = formatLongDate(raw, locale);
    } else values[f.key] = String(raw);
  }
  return values;
}

/** Used keys with an empty value (or not in the map). Keys only. */
export function findMissing(
  used: readonly string[],
  values: Readonly<Record<string, string>>,
): string[] {
  return used.filter((k) => !values[k]).sort();
}

/** Used keys whose value has characters the PDF fonts cannot draw. Keys only. */
export function findUnsupported(
  used: readonly string[],
  values: Readonly<Record<string, string>>,
  unsupportedChars: (text: string) => string[],
): string[] {
  return used.filter((k) => values[k] && unsupportedChars(values[k]).length > 0).sort();
}
