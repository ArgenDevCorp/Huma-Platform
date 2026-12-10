import { careersUrl } from "./careers-seo";

/**
 * sitemap.xml of one company's portal (P1.8): the portal and its live postings, nothing else.
 * There is no global sitemap or company index (it would let anyone enumerate the customers), and
 * robots.txt does not list company sitemaps: each company submits its own in Search Console.
 */

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => XML_ESCAPES[char]);
}

/** YYYY-MM-DD of a timestamp, or null when it does not parse. */
function day(iso: string): string | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export function careersSitemapXml(
  origin: string,
  orgSlug: string,
  postings: readonly { job_slug: string; published_at: string }[],
): string {
  const entry = (path: string, lastmod: string | null) =>
    `  <url><loc>${escapeXml(careersUrl(origin, path))}</loc>${
      lastmod ? `<lastmod>${lastmod}</lastmod>` : ""
    }</url>`;
  const newest = postings
    .map((posting) => day(posting.published_at))
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entry(`/careers/${orgSlug}`, newest ?? null),
    ...postings.map((posting) =>
      entry(`/careers/${orgSlug}/${posting.job_slug}`, day(posting.published_at)),
    ),
    "</urlset>",
    "",
  ].join("\n");
}

export const careersSitemapPath = (orgSlug: string) => `/careers/${orgSlug}/sitemap.xml`;
