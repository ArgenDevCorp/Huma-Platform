/**
 * Input of the portal settings save (P1.3, P1.7). Pure, so the server-side checks (the WCAG AA
 * contrast of the accent above all) are unit tested without a request.
 */
import { z } from "zod";
import {
  ABOUT_MAX,
  accentPassesAA,
  isValidLinkedin,
  isValidWebsite,
  normalizeHex,
  RESPONSE_DAYS_MAX,
  WELCOME_MAX,
} from "./portal-branding";

/** Control characters (the database refuses them too); Sobre nosotros keeps its line breaks. */
function hasControlChars(text: string, allowNewline: boolean): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0);
    if ((code < 32 && !(allowNewline && code === 10)) || code === 127) return true;
  }
  return false;
}

export const portalScope = z.object({ orgId: z.guid() });

const blank = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((value) => value.trim())
    .pipe(z.string().max(max));

/**
 * The accent: null or an empty string clears it (the HUMA primary). Anything else must be a hex
 * colour that passes WCAG AA on every surface it meets; a malformed value is refused, never read
 * as "no accent". The database only checks the format: this is the one contrast check on save
 * (the public read checks again and never applies a colour that fails).
 */
const accentColor = z
  .string()
  .max(32)
  .nullable()
  .transform((value, ctx) => {
    if (value === null || value.trim() === "") return null;
    const hex = normalizeHex(value);
    if (hex === null) {
      ctx.addIssue({ code: "custom", message: "invalid accent" });
      return z.NEVER;
    }
    return hex;
  })
  .refine((value) => value === null || accentPassesAA(value), { message: "accent fails AA" });

export const portalSettingsInput = portalScope.extend({
  accentColor,
  welcome: blank(WELCOME_MAX).refine((value) => !hasControlChars(value, false)),
  about: z
    .string()
    .max(ABOUT_MAX * 2)
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().max(ABOUT_MAX))
    .refine((value) => !hasControlChars(value, true)),
  websiteUrl: blank(500).refine((value) => value === "" || isValidWebsite(value)),
  linkedinUrl: blank(500).refine((value) => value === "" || isValidLinkedin(value)),
  responseDays: z.number().int().min(1).max(RESPONSE_DAYS_MAX).nullable(),
});
