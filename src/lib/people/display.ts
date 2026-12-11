/** Display helpers shared by the people screens (B22 T2, from Nómina). */
import type { PayrollPerson } from "./model";

/** Stored values (Spanish identifiers of PayrollPerson) → catalog key used to display them. */
export const valueKeys: Record<string, string> = {
  Activo: "payroll.lifecycle.active",
  "En proceso de baja": "payroll.lifecycle.leaving",
  Baja: "payroll.lifecycle.exited",
  "Próximo ingreso": "payroll.lifecycle.upcoming",
  Renuncia: "payroll.exitTypes.resignation",
  Desvinculación: "payroll.exitTypes.termination",
  "Ingreso cancelado": "payroll.exitTypes.hireCancelled",
  Presencial: "payroll.modality.onsite",
  Híbrido: "payroll.modality.hybrid",
  Remoto: "payroll.modality.remote",
  "Mejor oferta externa": "payroll.reasons.betterOffer",
  "Motivos personales": "payroll.reasons.personal",
  "Fin de proyecto": "payroll.reasons.projectEnd",
  Desempeño: "payroll.reasons.performance",
  Reestructuración: "payroll.reasons.restructuring",
  Otro: "payroll.reasons.other",
};

/** Exit reasons offered when starting an exit (stored as typed). */
export const EXIT_REASONS = [
  "Mejor oferta externa",
  "Motivos personales",
  "Fin de proyecto",
  "Desempeño",
  "Reestructuración",
  "Otro",
] as const;

/** Translated label of a stored value, or the value itself. */
export function valueLabel(value: string, t: (key: string) => string): string {
  return valueKeys[value] ? t(valueKeys[value]) : value;
}

/** YYYY-MM-DD → localized dd/mm/yyyy ("—" when empty). */
export function formatDate(iso: string | null | undefined, locale: string): string {
  return iso
    ? new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${iso}T00:00:00Z`))
    : "—";
}

/** Whole days between hire and exit (or today), never negative. */
export function tenureDays(p: Pick<PayrollPerson, "exitDate" | "joined">, today: string): number {
  return Math.max(
    0,
    Math.floor((Date.parse(p.exitDate || today) - Date.parse(p.joined)) / 86400000),
  );
}
