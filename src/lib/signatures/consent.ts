/**
 * Consent text of the electronic acknowledgement (docs/B6-DESIGN.md §4). The page shows the
 * string built here and sends it whole; the server rebuilds it with the same function from
 * database values and rejects a mismatch, so what is stored is exactly what was shown. The
 * text names the first 16 hex characters of the document SHA-256 (the RPC checks it too).
 *
 * The catalogs are imported directly (not through i18n.tsx) so the server and the page use
 * the same strings in the same locale regardless of the visitor's UI language.
 */
import enPublic from "@/locales/en/signaturePublic";
import esPublic from "@/locales/es/signaturePublic";

export const CONSENT_VERSION = "2026-12-v1";
/** B15: payslips use their own text ("receipt record", DRAFT legal) and version letter `p`. */
export const CONSENT_VERSION_PAYSLIP = "2027-01-p1";

export type SignatureDocumentKind = "payslip" | "document";

/** The server picks it from the kind it read in the database, never from the page. */
export function consentVersion(kind: SignatureDocumentKind): string {
  return kind === "payslip" ? CONSENT_VERSION_PAYSLIP : CONSENT_VERSION;
}
export const CONSENT_SHA_PREFIX = 16;

export type ConsentLocale = "es" | "en";

export type ConsentInput = { orgName: string; documentName: string; sha256: string };

/** Collapses control characters and whitespace so the stored text is one clean paragraph. */
function clean(value: string, max: number): string {
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
  );
}

export function consentText(
  locale: ConsentLocale,
  input: ConsentInput,
  kind: SignatureDocumentKind = "document",
): string {
  const catalog = (locale === "en" ? enPublic : esPublic).consent;
  const template = kind === "payslip" ? catalog.payslipText : catalog.text;
  const vars: Record<string, string> = {
    company: clean(input.orgName, 120) || "HUMA",
    document: clean(input.documentName, 200),
    sha: input.sha256.slice(0, CONSENT_SHA_PREFIX),
  };
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

export async function sha256Text(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
