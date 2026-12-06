/** Printable record sheet (B22 T1, from Legajos). */
import type { PayrollPerson } from "@/lib/people/model";
import { translate } from "@/lib/i18n";
import { downloadBlob } from "@/lib/file-store";
import type { EmployeeFileRow } from "@/lib/files/types";
import { fileFolderLabel } from "./file-format";

export type RecordSheetPerson = {
  /** "LG-0001" */
  fileNumber: string;
  name: string;
  area: string;
  role: string;
  country: string;
  joinedIso: string;
  lifecycle?: PayrollPerson["lifecycle"];
};

export const LIFECYCLE_KEY: Record<PayrollPerson["lifecycle"], string> = {
  Activo: "records.lifecycle.active",
  "En proceso de baja": "records.lifecycle.offboarding",
  Baja: "records.lifecycle.terminated",
  "Próximo ingreso": "records.lifecycle.upcoming",
};

/** Downloadable record sheet (printable HTML) with data and document list. */
export function downloadRecordSheet(r: RecordSheetPerson, docs: EmployeeFileRow[]) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(key, vars);
  const locale = t("records.sheet.lang") === "en" ? "en-US" : "es-AR";
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = [
    [t("records.sheet.fileNumber"), r.fileNumber],
    [t("records.sheet.name"), r.name],
    [t("records.sheet.area"), r.area],
    [t("records.sheet.role"), r.role],
    [t("records.sheet.country"), r.country],
    [t("records.sheet.joined"), (r.joinedIso || "").split("-").reverse().join("/")],
    [t("records.sheet.status"), r.lifecycle ? t(LIFECYCLE_KEY[r.lifecycle]) : "—"],
  ];
  const html = `<!doctype html><html lang="${t("records.sheet.lang")}"><head><meta charset="utf-8"><title>${esc(t("records.sheet.docTitle", { fileNumber: r.fileNumber, name: r.name }))}</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#3A1747;margin:40px;max-width:720px}h1{font-size:28px;margin:0 0 4px}p.sub{color:#6E5A78;margin:0 0 24px}
table{border-collapse:collapse;width:100%;margin-bottom:24px}td{border-bottom:1px solid #E6E1D6;padding:8px 4px;font-size:14px}td:first-child{color:#6E5A78;width:40%}
h2{font-size:16px;margin:24px 0 8px}footer{margin-top:32px;font-size:12px;color:#6E5A78}</style></head><body>
<h1>${esc(t("records.sheet.heading", { name: r.name }))}</h1><p class="sub">${esc(t("records.sheet.generatedOn", { date: new Date().toLocaleDateString(locale) }))}</p>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v || "—")}</td></tr>`).join("")}</table>
<h2>${esc(t("records.sheet.uploadedDocs", { count: docs.length }))}</h2><table>${docs.length ? docs.map((d) => `<tr><td>${esc(fileFolderLabel(d, t))}</td><td>${esc(d.name)}</td></tr>`).join("") : `<tr><td colspan=2>${esc(t("records.sheet.noDocs"))}</td></tr>`}</table>
<footer>${esc(t("records.sheet.printHint"))}</footer></body></html>`;
  downloadBlob(
    new Blob([html], { type: "text/html;charset=utf-8" }),
    t("records.sheet.fileName", { fileNumber: r.fileNumber }),
  );
}
