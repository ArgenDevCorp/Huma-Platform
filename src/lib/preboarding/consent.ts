/**
 * Preboarding consent (Ley 25.326, design 5.5). The server stores the version, the locale and
 * the sha256 of the raw template (before `{orgName}` is interpolated) with every submission.
 * `consent.test.ts` pins the hashes: editing the text without bumping the version fails CI.
 */
import en from "@/locales/en/consent";
import es from "@/locales/es/consent";

export const PREBOARDING_CONSENT_VERSION = "2026-12-v1";
export const CONSENT_LOCALES = ["es", "en"] as const;
export type ConsentLocale = (typeof CONSENT_LOCALES)[number];

const TEMPLATES: Record<ConsentLocale, string> = {
  es: es.preboarding.text,
  en: en.preboarding.text,
};

export function consentTemplate(locale: ConsentLocale): string {
  return TEMPLATES[locale];
}

/** Lower-case sha256 hex of the raw template. */
export async function consentHash(locale: ConsentLocale): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(consentTemplate(locale)),
  );
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
