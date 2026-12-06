/**
 * CSV export of a batch (decision 38): file number, name, area, status and dates. No CUIL and
 * no mails; every cell neutralized against formula injection.
 */
import { toCsv } from "@/lib/csv";
import { itemDisplayStatus } from "./status";
import type { PayslipItemRow } from "./types";

const HEADERS = {
  es: [
    "Legajo",
    "Nombre",
    "Área",
    "Estado",
    "Enviado",
    "Visto",
    "Firmado",
    "Rechazado",
    "Motivo del rechazo",
    "Vence",
  ],
  en: [
    "File number",
    "Name",
    "Area",
    "Status",
    "Sent",
    "Viewed",
    "Signed",
    "Declined",
    "Decline reason",
    "Expires",
  ],
};

const day = (v: string | null) => (v ? v.slice(0, 10) : "");

export function csvForPayslipItems(rows: readonly PayslipItemRow[], locale: string): string {
  const headers = locale === "en" ? HEADERS.en : HEADERS.es;
  return toCsv([
    headers,
    ...rows.map((r) => [
      r.fileNumber ?? "",
      r.fullName,
      r.departmentName ?? "",
      itemDisplayStatus(r),
      day(r.sentOn),
      day(r.linkViewedAt),
      day(r.signedOn ?? r.signedAt),
      day(r.declinedAt),
      r.declineReason ?? "",
      day(r.linkExpiresAt),
    ]),
  ]);
}
