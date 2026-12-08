/**
 * CUIL helpers for payslip matching (decisions 14, 15 and 17). Pure: used in the browser (to
 * find identifiers in the PDF text) and in the Worker (to derive the DNI and mask names).
 */
import { isValidCuil } from "@/lib/people/schemas";

export { isValidCuil };

/** Person prefixes (20, 23, 24, 25, 26, 27). Companies use 30, 33 and 34. */
const PERSON_PREFIXES = new Set(["20", "23", "24", "25", "26", "27"]);

/** Digits only: `20-12345678-9`, `20.12345678.9` and `20 12345678 9` give `20123456789`. */
export function normalizeCuil(value: string): string {
  return value.replace(/[\s.-]/g, "");
}

/** Valid CUIL (check digit) with a person prefix. */
export function isPersonCuil(value: string): boolean {
  const digits = normalizeCuil(value);
  return /^\d{11}$/.test(digits) && PERSON_PREFIXES.has(digits.slice(0, 2)) && isValidCuil(digits);
}

/**
 * 11 digits, optionally split as 2-8-1 by dashes, dots or spaces. Not preceded or followed by
 * another digit, so a longer number (a CBU) never yields a CUIL.
 */
const CUIL_PATTERN = /(?<!\d)\d{2}[\s.-]?\d{2}\.?\d{3}\.?\d{3}[\s.-]?\d(?!\d)/g;

/**
 * Person CUILs found in a text, in order and without repeats. The employer's CUIT is never a
 * CUIL (decision 14): it is dropped even when it has a person prefix (sole proprietor).
 */
export function findCuils(text: string, employerTaxId: string | null): string[] {
  const employer = employerTaxId ? normalizeCuil(employerTaxId) : null;
  const found: string[] = [];
  for (const match of text.matchAll(CUIL_PATTERN)) {
    const digits = normalizeCuil(match[0]);
    if (digits === employer || !isPersonCuil(digits)) continue;
    if (!found.includes(digits)) found.push(digits);
  }
  return found;
}

/** The DNI inside a CUIL (8 middle digits), with and without the leading zero. */
export function dniVariantsFromCuil(cuil: string): string[] {
  const digits = normalizeCuil(cuil);
  if (!/^\d{11}$/.test(digits)) return [];
  const dni = digits.slice(2, 10);
  const trimmed = dni.replace(/^0+/, "");
  return trimmed && trimmed !== dni ? [dni, trimmed] : [dni];
}

/** `20-****5678-9`: what the review screen shows. */
export function maskCuil(cuil: string): string {
  const digits = normalizeCuil(cuil);
  if (!/^\d{11}$/.test(digits)) return "•••";
  return `${digits.slice(0, 2)}-****${digits.slice(6, 10)}-${digits.slice(10)}`;
}

/**
 * Every run of 7 or more digits (one non-alphanumeric character allowed between two digits:
 * dashes, dots, spaces, `_`, `/`…) becomes `•` except its last 3 digits (decision 17). Same
 * class as `private.payslip_no_digit_run` (`[^0-9A-Za-z]`), so whatever passes here passes the
 * database check. Applied to ZIP entry names and file names before they reach the database, so
 * a CUIL or DNI never lands there in clear.
 */
export function maskDigitRuns(value: string): string {
  return value.replace(/\d(?:[^0-9A-Za-z]?\d){6,}/gu, (run) => {
    const digits = run.replace(/\D/g, "");
    return "•".repeat(Math.max(1, digits.length - 3)) + digits.slice(-3);
  });
}
