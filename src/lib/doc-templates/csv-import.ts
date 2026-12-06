/**
 * CSV of field values for a batch (decision 27): a `legajo` column plus one column per field
 * key. `;` or `,` separator (detected from the header), BOM tolerated, quoted values. Parsed in
 * the browser; the server validates every value again. Errors carry row and column, never the
 * value.
 */
import { validateFieldValues, type FieldValues } from "./schemas";
import type { CustomField } from "./types";

export const CSV_MAX_BYTES = 1024 * 1024;
export const CSV_MAX_ROWS = 200;

export type CsvError = { row: number; column: string; reason: string };
export type CsvResult = {
  /** employeeId → values. */
  values: Record<string, FieldValues>;
  errors: CsvError[];
};

/** Splits CSV text into rows of cells (RFC 4180 quotes). */
export function splitCsv(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function parseGenerationCsv(
  text: string,
  fields: readonly CustomField[],
  /** File number (legajo) → employee id, for the employees that can be in the batch. */
  roster: ReadonlyMap<string, string>,
): CsvResult {
  const errors: CsvError[] = [];
  if (new TextEncoder().encode(text).length > CSV_MAX_BYTES) {
    return { values: {}, errors: [{ row: 0, column: "", reason: "too_large" }] };
  }
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows = splitCsv(clean, sep);
  if (!rows.length) return { values: {}, errors: [{ row: 0, column: "", reason: "empty" }] };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const legajoIdx = header.indexOf("legajo");
  if (legajoIdx === -1) errors.push({ row: 1, column: "legajo", reason: "missing_column" });
  const known = new Set(fields.map((f) => f.key));
  header.forEach((h, idx) => {
    if (idx !== legajoIdx && h && !known.has(h))
      errors.push({ row: 1, column: h.slice(0, 40), reason: "unknown_column" });
  });
  if (rows.length - 1 > CSV_MAX_ROWS) errors.push({ row: 0, column: "", reason: "too_many_rows" });
  if (errors.length) return { values: {}, errors };

  const values: Record<string, FieldValues> = {};
  const seen = new Set<string>();
  rows.slice(1).forEach((cells, i) => {
    const rowNo = i + 2;
    const legajo = (cells[legajoIdx] ?? "").trim();
    const employeeId = roster.get(legajo);
    if (!legajo || !employeeId) {
      errors.push({ row: rowNo, column: "legajo", reason: "unknown_employee" });
      return;
    }
    if (seen.has(legajo)) {
      errors.push({ row: rowNo, column: "legajo", reason: "duplicate" });
      return;
    }
    seen.add(legajo);
    const raw: Record<string, string> = {};
    header.forEach((h, idx) => {
      if (idx !== legajoIdx && known.has(h)) raw[h] = (cells[idx] ?? "").trim();
    });
    const res = validateFieldValues(fields, raw);
    if (!res.ok) {
      for (const e of res.errors) errors.push({ row: rowNo, column: e.key, reason: e.reason });
      return;
    }
    values[employeeId] = res.values;
  });
  return { values, errors };
}
