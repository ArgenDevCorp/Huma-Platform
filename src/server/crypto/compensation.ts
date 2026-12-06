/**
 * Salary amounts (B19 decision 12): sealed with the B10 v1 envelope over a FIXED-WIDTH plaintext
 * (12 integer digits zero-padded, a dot and 2 decimals: "000001500000.00", always 15 chars), so
 * the envelope length never reveals the order of magnitude. AAD:
 * huma:v1:<org>:employee_compensations.amount:<row id>.
 */
import { envelopeVersion, open, seal, valueAad } from "./envelope";
import { DecryptError } from "./errors";
import type { OrgKeyring } from "./org-keys";
import type { KeyLookup } from "./sensitive";

const AMOUNT_PATTERN = /^(\d{1,12})(?:\.(\d{1,2}))?$/;
const FIXED_PATTERN = /^\d{12}\.\d{2}$/;

/** Canonical decimal ("1500000.00") or null when invalid (<= 0, > 999999999999.99, > 2 decimals). */
export function normalizeAmount(input: string): string | null {
  const m = AMOUNT_PATTERN.exec(input.trim());
  if (!m) return null;
  const int = m[1].replace(/^0+(?=\d)/, "");
  const dec = (m[2] ?? "").padEnd(2, "0");
  if (/^0+$/.test(int) && /^0+$/.test(dec)) return null;
  return `${int}.${dec}`;
}

/** "1500000.00" → "000001500000.00". */
export function fixedWidthAmount(canonical: string): string {
  const [int, dec] = canonical.split(".");
  return `${int.padStart(12, "0")}.${dec}`;
}

function compensationAad(organizationId: string, id: string) {
  return valueAad(organizationId, "employee_compensations", "amount", id);
}

export async function sealAmount(
  ring: OrgKeyring,
  organizationId: string,
  id: string,
  amount: string,
): Promise<string> {
  const canonical = normalizeAmount(amount);
  if (!canonical) throw new Error("invalid_amount");
  return seal(
    ring.data.key,
    ring.data.version,
    fixedWidthAmount(canonical),
    compensationAad(organizationId, id),
  );
}

/** Opens an amount envelope and returns the canonical decimal. */
export async function openAmount(
  lookup: KeyLookup,
  organizationId: string,
  id: string,
  envelope: string,
): Promise<string> {
  const plain = await open(envelope, compensationAad(organizationId, id), lookup);
  if (!FIXED_PATTERN.test(plain)) throw new DecryptError("format");
  const canonical = normalizeAmount(plain);
  if (!canonical) throw new DecryptError("format");
  return canonical;
}

/** Re-seals an amount with the active DEK (key rotation); null when it already uses it. */
export async function resealAmount(
  ring: OrgKeyring,
  organizationId: string,
  id: string,
  envelope: string,
): Promise<string | null> {
  if (envelopeVersion(envelope) === ring.data.version) return null;
  const canonical = await openAmount((v) => ring.dataKey(v), organizationId, id, envelope);
  return sealAmount(ring, organizationId, id, canonical);
}
