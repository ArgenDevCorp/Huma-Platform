// Shared CSV cell encoding. Cells that a spreadsheet would read as a formula (= + - @, tab or
// CR at the start) get a leading apostrophe; plain numbers such as "-3" or "-1,5%" stay as they
// are because they cannot run anything.

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(?:[.,]\d+)?%?$/;

/** Text of a cell with formula injection neutralized (not quoted). */
export function neutralizeCsv(value: unknown): string {
  if (value == null) return "";
  const text = String(value);
  if (typeof value === "number" || PLAIN_NUMBER.test(text)) return text;
  return FORMULA_START.test(text) ? `'${text}` : text;
}

/** One quoted, neutralized CSV cell. */
export function csvCell(value: unknown): string {
  return `"${neutralizeCsv(value).replace(/"/g, '""')}"`;
}

/** Rows of cells → CSV text (CRLF, every cell quoted). */
export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
