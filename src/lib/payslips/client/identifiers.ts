/** Identifiers of one page or file name (decisions 14, 16 and 17). Pure. */
import { findCuils } from "../cuil";
import type { PageIdentifiers, PageText } from "./types";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** First file number printed after one of the labels ("Legajo: 123"), or null. */
export function findFileNumber(text: string, labels: readonly string[]): number | null {
  for (const label of labels) {
    const re = new RegExp(
      `(?:^|[^\\p{L}])${escapeRegex(label)}\\s*[:#Nº°.]*\\s*(\\d{1,9})(?!\\d)`,
      "iu",
    );
    const m = re.exec(text);
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * CUILs from the spaced text; the joined text only helps when the spaced one has none (a
 * number split in fragments), so two unrelated numbers are never glued into a fake CUIL when
 * the page already has a real one.
 */
export function pageIdentifiers(
  page: PageText,
  employerTaxId: string | null,
  fileNumberLabels: readonly string[] | null,
): PageIdentifiers {
  let cuils = findCuils(page.spaced, employerTaxId);
  if (cuils.length === 0) cuils = findCuils(page.joined, employerTaxId);
  const fileNumber = fileNumberLabels ? findFileNumber(page.spaced, fileNumberLabels) : null;
  return { cuils, fileNumber };
}

/** CUIL in a file or ZIP entry name (11 digits with or without separators). */
export function fileNameCuil(name: string, employerTaxId: string | null): string | null {
  const base = name.split("/").pop() ?? name;
  const found = findCuils(base.replace(/_/g, " "), employerTaxId);
  return found.length === 1 ? found[0] : null;
}
