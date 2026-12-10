import { describe, expect, it } from "vitest";
import { careersSitemapPath, careersSitemapXml, escapeXml } from "./careers-sitemap";

describe("company sitemap", () => {
  it("lists each live posting (never the portal, which is outside its directory) with absolute URLs and dates", () => {
    const xml = careersSitemapXml("https://huma.test/", "andina", [
      { job_slug: "analista", published_at: "2026-12-01T12:00:00Z" },
      { job_slug: "dev", published_at: "2026-12-05T08:00:00Z" },
    ]);
    expect(xml).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url><loc>https://huma.test/careers/andina/analista</loc><lastmod>2026-12-01</lastmod></url>",
        "  <url><loc>https://huma.test/careers/andina/dev</loc><lastmod>2026-12-05</lastmod></url>",
        "</urlset>",
        "",
      ].join("\n"),
    );
  });

  it("is still a valid sitemap without postings", () => {
    const xml = careersSitemapXml("https://huma.test", "andina", []);
    expect(xml).toContain("<urlset");
    expect(xml).toContain("</urlset>");
    expect(xml).not.toContain("<url>");
  });

  it("escapes XML", () => {
    expect(escapeXml(`a&b<c>"d"'e'`)).toBe("a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;");
    const xml = careersSitemapXml("https://huma.test/?a=1&b=<2>", "andina", [
      { job_slug: "dev", published_at: "2026-12-05T08:00:00Z" },
    ]);
    expect(xml).toContain("<loc>");
    expect(xml).not.toMatch(/<loc>[^<]*[&](?!amp;|lt;|gt;|quot;|apos;)/);
  });

  it("only lists URLs under the sitemap's own directory", () => {
    const xml = careersSitemapXml("https://huma.test", "andina", [
      { job_slug: "dev", published_at: "2026-12-05T08:00:00Z" },
    ]);
    const dir = "https://huma.test" + careersSitemapPath("andina").replace(/sitemap\.xml$/, "");
    for (const [, loc] of xml.matchAll(/<loc>([^<]*)<\/loc>/g))
      expect(loc.startsWith(dir)).toBe(true);
  });

  it("has one path per company", () => {
    expect(careersSitemapPath("andina")).toBe("/careers/andina/sitemap.xml");
  });
});
