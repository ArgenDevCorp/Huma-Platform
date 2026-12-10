import { DEFAULT_TIMEZONE } from "@/lib/org-today";
import { calendarDayDiff } from "./calendar-days";
import { parsePostingDescription } from "./posting-format";
import {
  schemaEmploymentType,
  schemaSalaryUnit,
  type EmploymentType,
  type PublicSalary,
  type WorkMode,
} from "./posting-facts";

/**
 * Public careers pages: origin of an application (?source=), metadata, JSON-LD and relative
 * dates. Pure functions; the routes pass the absolute base URL that the server resolved.
 */

/** Closed list of origins (P0.7). Anything else is dropped, never echoed. */
export const CAREERS_SOURCES = [
  "linkedin",
  "whatsapp",
  "copy",
  "email",
  "referral",
  "other",
] as const;
export type CareersSource = (typeof CAREERS_SOURCES)[number];

export function readCareersSource(raw: unknown): CareersSource | undefined {
  return typeof raw === "string" && (CAREERS_SOURCES as readonly string[]).includes(raw)
    ? (raw as CareersSource)
    : undefined;
}

/** Search params of the public pages: only a valid source survives. */
export function careersSearch(search: Record<string, unknown>): { source?: CareersSource } {
  const source = readCareersSource(search.source);
  return source ? { source } : {};
}

/** Absolute URL of a public path, never with a query (canonical, og:url, share links). */
export function careersUrl(origin: string, path: string): string {
  return new URL(path, `${origin.replace(/\/+$/, "")}/`).toString();
}

/** URL to share on a channel: the canonical plus its origin tag. */
export function shareUrl(canonical: string, source: CareersSource): string {
  const url = new URL(canonical);
  url.search = "";
  url.searchParams.set("source", source);
  return url.toString();
}

/** Plain text of a posting (blocks joined), cut at a word near `max` characters. */
export function plainExcerpt(text: string | null | undefined, max = 155): string {
  const plain = parsePostingDescription(text)
    .map((block) => (block.type === "list" ? block.items.join(", ") : block.text))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:]+$/, "")}…`;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/** HTML for JobPosting.description, built from the parsed blocks (never the raw text). */
export function postingDescriptionHtml(text: string | null | undefined): string {
  return parsePostingDescription(text)
    .map((block) =>
      block.type === "heading"
        ? `<h2>${escapeHtml(block.text)}</h2>`
        : block.type === "list"
          ? `<ul>${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
          : `<p>${escapeHtml(block.text).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
}

/**
 * JSON for a <script type="application/ld+json">. Every "<" becomes < so no value can close
 * the script element ("</script>") or open a comment; ">", "&" and the JS line separators are
 * escaped too. The result is still valid JSON with the same values.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export type JobPostingInput = {
  title: string;
  description: string | null;
  /** P1.4 sections, each under its own heading in the description. */
  requirements?: string | null;
  benefits?: string | null;
  sectionTitles?: { requirements: string; benefits: string };
  /** P1.1 facts. */
  workMode?: WorkMode | null;
  employmentType?: EmploymentType | null;
  /** P1.5 only when the company published it. */
  salary?: PublicSalary | null;
  publishedAt: string;
  closesAt: string | null;
  company: string;
  logoUrl: string | null;
  /** P1.3 company website (https, checked): hiringOrganization.sameAs. */
  websiteUrl?: string | null;
  city: string | null;
  country: string | null;
  url: string;
  jobSlug: string;
  directApply: boolean;
};

/** Description, then Requisitos and Beneficios under their headings (escaped blocks only). */
export function jobPostingDescriptionHtml(input: JobPostingInput): string {
  const sections = [postingDescriptionHtml(input.description)];
  for (const key of ["requirements", "benefits"] as const) {
    const body = postingDescriptionHtml(input[key]);
    if (body && input.sectionTitles)
      sections.push(`<h2>${escapeHtml(input.sectionTitles[key])}</h2>${body}`);
    else if (body) sections.push(body);
  }
  return sections.join("");
}

/**
 * schema.org JobPosting of a public posting (P0.3, P1.1, P1.5). Optional fields only when there
 * is data. Google requires jobLocation, or for a fully remote job jobLocationType TELECOMMUTE with
 * applicantLocationRequirements; both need the country, so a posting without a location gets no
 * JSON-LD at all rather than an invalid one.
 */
export function jobPostingJsonLd(input: JobPostingInput): Record<string, unknown> | null {
  if (!input.country) return null;
  const hiringOrganization: Record<string, unknown> = {
    "@type": "Organization",
    name: input.company,
  };
  if (input.logoUrl) hiringOrganization.logo = input.logoUrl;
  if (input.websiteUrl) hiringOrganization.sameAs = input.websiteUrl;
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: input.title,
    description: jobPostingDescriptionHtml(input) || `<p>${escapeHtml(input.title)}</p>`,
    datePosted: input.publishedAt,
    hiringOrganization,
    identifier: { "@type": "PropertyValue", name: input.company, value: input.jobSlug },
    url: input.url,
  };
  if (input.closesAt) data.validThrough = input.closesAt;
  const address: Record<string, string> = {
    "@type": "PostalAddress",
    addressCountry: input.country,
  };
  if (input.city) address.addressLocality = input.city;
  if (input.workMode === "remote") {
    data.jobLocationType = "TELECOMMUTE";
    data.applicantLocationRequirements = { "@type": "Country", name: input.country };
  } else data.jobLocation = { "@type": "Place", address };
  if (input.employmentType) data.employmentType = schemaEmploymentType(input.employmentType);
  if (input.salary) {
    const value: Record<string, unknown> = {
      "@type": "QuantitativeValue",
      unitText: schemaSalaryUnit(input.salary.period),
    };
    // Only a floor ("Desde") is a minValue, never an exact value; value is for min equal to max.
    if (input.salary.max === null) value.minValue = input.salary.min;
    else if (input.salary.max !== input.salary.min) {
      value.minValue = input.salary.min;
      value.maxValue = input.salary.max;
    } else value.value = input.salary.min;
    data.baseSalary = { "@type": "MonetaryAmount", currency: input.salary.currency, value };
  }
  if (input.directApply) data.directApply = true;
  return data;
}

type MetaTag =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string };

/** Description, Open Graph, Twitter card and canonical of a public page (P0.2). */
export function careersHead(input: {
  title: string;
  description: string;
  url: string;
  image: string;
  type?: "website" | "article";
  noindex?: boolean;
}): { meta: MetaTag[]; links: { rel: string; href: string }[] } {
  const meta: MetaTag[] = [
    { title: input.title },
    { name: "description", content: input.description },
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:type", content: input.type ?? "website" },
    { property: "og:url", content: input.url },
    { property: "og:image", content: input.image },
    { name: "twitter:card", content: "summary" },
    { name: "twitter:title", content: input.title },
    { name: "twitter:description", content: input.description },
    { name: "twitter:image", content: input.image },
  ];
  if (input.noindex) meta.push({ name: "robots", content: "noindex, nofollow" });
  return { meta, links: input.noindex ? [] : [{ rel: "canonical", href: input.url }] };
}

/** Generic HUMA image when the company has no logo (raster: og:image does not take SVG). */
export const CAREERS_FALLBACK_IMAGE = "/og-huma.png";

function safeDayDiff(from: Date, to: Date, timeZone: string): number {
  try {
    return calendarDayDiff(from, to, timeZone);
  } catch {
    return calendarDayDiff(from, to, DEFAULT_TIMEZONE);
  }
}

/** Calendar days since publication in the company's zone (0 = today). */
export function daysSincePosted(publishedAt: string, now: number, timeZone: string): number {
  const published = new Date(publishedAt);
  if (Number.isNaN(published.getTime())) return 0;
  return Math.max(0, safeDayDiff(published, new Date(now), timeZone));
}

/** "hoy", "ayer", "hace 3 días" (es) / "today", "yesterday", "3 days ago" (en). */
export function relativeDays(days: number, lang: string): string {
  return new Intl.RelativeTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    numeric: "auto",
  }).format(-days, "day");
}

/** "Nuevo" for 7 days (published today counts as day 0). */
export const NEW_POSTING_DAYS = 7;
export function isNewPosting(publishedAt: string, now: number, timeZone: string): boolean {
  return daysSincePosted(publishedAt, now, timeZone) < NEW_POSTING_DAYS;
}

/** "Cierra el…" on the cards only when the last day is at most 7 days away. */
export function closesSoon(closesAt: string | null, now: number, timeZone: string): boolean {
  if (!closesAt) return false;
  const lastDay = new Date(Date.parse(closesAt) - 1);
  if (Number.isNaN(lastDay.getTime())) return false;
  return safeDayDiff(new Date(now), lastDay, timeZone) <= 7;
}
