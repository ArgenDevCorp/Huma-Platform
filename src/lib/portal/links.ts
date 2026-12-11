/** Company links shown in the portal ("Enlaces de la empresa"), edited in Ajustes > Portal. */
import { z } from "zod";

export type CompanyLink = { label: string; url: string };

export const LINK_LABEL_MAX = 80;
export const LINK_URL_MAX = 2048;
export const LINKS_MAX = 12;

const HTTPS = /^https:\/\/[^\s<>"]+$/;

/** Same rule as the database check: https only, no spaces or markup characters. */
export const isValidLinkUrl = (url: string) => url.length <= LINK_URL_MAX && HTTPS.test(url);

export const companyLinkInput = z
  .object({
    label: z
      .string()
      .trim()
      .min(1)
      .max(LINK_LABEL_MAX)
      .regex(/^[^\r\n]*$/),
    url: z.string().trim().max(LINK_URL_MAX).regex(HTTPS),
  })
  .strict();

export const companyLinksInput = z.object({
  links: z.array(companyLinkInput).max(LINKS_MAX),
});

/** RPC payload → links (anything malformed or not https is dropped). */
export function toCompanyLinks(v: unknown): CompanyLink[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((r): CompanyLink[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    if (typeof o.label !== "string" || typeof o.url !== "string" || !isValidLinkUrl(o.url))
      return [];
    return [{ label: o.label, url: o.url }];
  });
}

/** Host shown under each link ("intra.example.com"). */
export function linkHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
