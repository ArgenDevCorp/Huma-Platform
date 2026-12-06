/**
 * Sample values of the variable catalog (decision 23): the HTML preview and the "sample PDF"
 * never use an employee's data. Pure, shared by the screens and the server.
 */
import type { CustomField, DocLocale } from "./types";
import { formatLongDate, formatMoney, formatNumber } from "./fill";

const SAMPLE: Record<DocLocale, Record<string, string>> = {
  es: {
    nombre: "Ana",
    apellido: "García",
    nombre_completo: "Ana García",
    legajo: "1024",
    puesto: "Analista de RR.HH.",
    area: "Personas",
    ubicacion: "Buenos Aires, Argentina",
    modalidad: "Híbrida",
    tipo_contrato: "Relación de dependencia",
    jornada: "Jornada completa",
    fecha_ingreso: "3 de marzo de 2023",
    fecha_egreso: "",
    antiguedad: "3 años",
    jefe: "Martín López",
    mail_laboral: "ana.garcia@empresa.com",
    fecha_nacimiento: "14 de julio de 1994",
    nacionalidad: "Argentina",
    mail_personal: "ana@example.com",
    telefono: "+54 11 5555-0000",
    tipo_documento: "DNI",
    numero_documento: "30123456",
    cuil: "27-30123456-4",
  },
  en: {
    nombre: "Ana",
    apellido: "García",
    nombre_completo: "Ana García",
    legajo: "1024",
    puesto: "HR Analyst",
    area: "People",
    ubicacion: "Buenos Aires, Argentina",
    modalidad: "Hybrid",
    tipo_contrato: "Employee",
    jornada: "Full time",
    fecha_ingreso: "March 3, 2023",
    fecha_egreso: "",
    antiguedad: "3 years",
    jefe: "Martín López",
    mail_laboral: "ana.garcia@company.com",
    fecha_nacimiento: "July 14, 1994",
    nacionalidad: "Argentine",
    mail_personal: "ana@example.com",
    telefono: "+54 11 5555-0000",
    tipo_documento: "National ID",
    numero_documento: "30123456",
    cuil: "27-30123456-4",
  },
};

/** Sample value map for a locale, with the company and today's date, plus the fields. */
export function sampleValues(
  locale: DocLocale,
  org: { displayName: string; legalName: string | null; taxIdFormatted: string },
  today: string,
  fields: readonly CustomField[] = [],
): Record<string, string> {
  const values: Record<string, string> = {
    ...SAMPLE[locale],
    empresa: org.displayName,
    razon_social: org.legalName || org.displayName,
    cuit_empresa: org.taxIdFormatted || "30-71234567-8",
    fecha_hoy: formatLongDate(today, locale),
  };
  for (const f of fields) {
    values[f.key] =
      f.type === "money"
        ? formatMoney(1500000, f.currency ?? "ARS", locale)
        : f.type === "number"
          ? formatNumber(12, locale)
          : f.type === "date"
            ? formatLongDate(today, locale)
            : `[${f.label}]`;
  }
  return values;
}
