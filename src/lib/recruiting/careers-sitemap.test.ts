import { describe, expect, it } from "vitest";
import { careersSitemapPath, careersSitemapXml, escapeXml } from "./careers-sitemap";

describe("company sitemap", () => {
  it("lists the portal and each live posting with absolute URLs and dates", () => {
    const xml = careersSitemapXml("https://huma.test/", "andina", [
      { job_slug: "analista", published_at: "2026-12-01T12:00:00Z" },
      { job_slug: "dev", published_at: "2026-12-05T08:00:00Z" },
    ]);
    expect(xml).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url><loc>https://huma.test/careers/andina</loc><lastmod>2026-12-05</lastmod></url>",
        "  <url><loc>https://huma.test/careers/andina/analista</loc><lastmod>2026-12-01</lastmod></url>",
        "  <url><loc>https://huma.test/careers/andina/dev</loc><lastmod>2026-12-05</lastmod></url>",
        "</urlset>",
        "",
      ].join("\n"),
    );
  });

  it("is still a valid sitemap without postings", () => {
    const xml = careersSitemapXml("https://huma.test", "andina", []);
    expect(xml).toContain("<url><loc>https://huma.test/careers/andina</loc></url>");
    expect(xml.match(/<url>/g)).toHaveLength(1);
  });

  it("escapes XML", () => {
    expect(escapeXml(`a&b<c>"d"'e'`)).toBe("a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;");
    const xml = careersSitemapXml("https://huma.test/?a=1&b=<2>", "andina", []);
    expect(xml).not.toMatch(/<loc>[^<]*[&](?!amp;|lt;|gt;|quot;|apos;)/);
  });

  it("has one path per company", () => {
    expect(careersSitemapPath("andina")).toBe("/careers/andina/sitemap.xml");
  });
});
