import { describe, expect, it } from "vitest";
import {
  careersHead,
  careersSearch,
  careersUrl,
  closesSoon,
  daysSincePosted,
  isNewPosting,
  jobPostingJsonLd,
  plainExcerpt,
  postingDescriptionHtml,
  readCareersSource,
  relativeDays,
  serializeJsonLd,
  shareUrl,
} from "./careers-seo";

const base = {
  title: "Analista",
  description: "Sobre el puesto\nBuscamos a alguien.\n\nRequisitos:\n- Excel\n- Inglés",
  publishedAt: "2026-12-01T12:00:00.000Z",
  closesAt: null,
  company: "Andina",
  logoUrl: null,
  city: null,
  country: null,
  url: "https://huma.test/careers/andina/analista",
  jobSlug: "analista",
  directApply: false,
};

describe("JSON-LD", () => {
  it("cannot close the script element from the title or the description", () => {
    const payload = jobPostingJsonLd({
      ...base,
      title: "</script><script>alert(1)</script>",
      description: "Hola </script><img src=x onerror=alert(1)> <!-- & \u2028",
      company: "A</script>",
      city: "</script>",
      country: "AR</script>",
    });
    expect(payload).not.toBeNull();
    const json = serializeJsonLd(payload);
    expect(json).not.toMatch(/[<>]/);
    expect(json.toLowerCase()).not.toContain("</script");
    expect(json).not.toContain("\u2028");
    // Still valid JSON with the original values.
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.title).toBe("</script><script>alert(1)</script>");
    expect(parsed.description).toContain("&lt;/script&gt;");
    expect(parsed.description).not.toContain("<img");
  });

  it("builds the description from the parsed blocks, escaped", () => {
    expect(postingDescriptionHtml(base.description)).toBe(
      "<h2>Sobre el puesto</h2><p>Buscamos a alguien.</p><h2>Requisitos:</h2><ul><li>Excel</li><li>Inglés</li></ul>",
    );
    expect(postingDescriptionHtml('a & b "c"')).toBe("<p>a &amp; b &quot;c&quot;</p>");
  });

  it("emits nothing for a posting without a location (Google requires jobLocation)", () => {
    expect(jobPostingJsonLd(base)).toBeNull();
    expect(jobPostingJsonLd({ ...base, city: "Córdoba" })).toBeNull();
  });

  it("leaves optional fields out without data", () => {
    const data = jobPostingJsonLd({ ...base, country: "Argentina" });
    expect(data).not.toHaveProperty("validThrough");
    expect(data?.jobLocation).toEqual({
      "@type": "Place",
      address: { "@type": "PostalAddress", addressCountry: "Argentina" },
    });
    expect(data).not.toHaveProperty("directApply");
    expect(data?.hiringOrganization).toEqual({ "@type": "Organization", name: "Andina" });
    expect(data).not.toHaveProperty("employmentType");
    expect(data?.identifier).toEqual({
      "@type": "PropertyValue",
      name: "Andina",
      value: "analista",
    });
  });

  it("adds closing date, location, logo and direct apply when present", () => {
    const data = jobPostingJsonLd({
      ...base,
      closesAt: "2026-12-31T03:00:00.000Z",
      city: "Córdoba",
      country: "Argentina",
      logoUrl: "https://cdn.test/logo.png",
      directApply: true,
    });
    expect(data?.validThrough).toBe("2026-12-31T03:00:00.000Z");
    expect(data?.jobLocation).toEqual({
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressCountry: "Argentina",
        addressLocality: "Córdoba",
      },
    });
    expect(data?.directApply).toBe(true);
    expect(data?.hiringOrganization).toMatchObject({ logo: "https://cdn.test/logo.png" });
  });
});

describe("JSON-LD P1.3 (company website)", () => {
  it("adds the website as hiringOrganization.sameAs, escaped like every value", () => {
    const payload = jobPostingJsonLd({
      ...base,
      country: "Argentina",
      websiteUrl: "https://andina.example/</script><script>alert(1)</script>",
    });
    const json = serializeJsonLd(payload);
    expect(json).not.toMatch(/[<>]/);
    const parsed = JSON.parse(json) as { hiringOrganization: Record<string, unknown> };
    expect(parsed.hiringOrganization.sameAs).toBe(
      "https://andina.example/</script><script>alert(1)</script>",
    );
  });

  it("leaves sameAs out without a website", () => {
    const payload = jobPostingJsonLd({ ...base, country: "Argentina", websiteUrl: null });
    expect((payload?.hiringOrganization as Record<string, unknown>).sameAs).toBeUndefined();
  });
});

describe("JSON-LD P1 (facts, sections, salary)", () => {
  const located = { ...base, city: "Rosario", country: "Argentina" };
  const titles = { requirements: "Requisitos", benefits: "Beneficios" };

  it("cannot close the script element from Requisitos or Beneficios", () => {
    const payload = jobPostingJsonLd({
      ...located,
      requirements: "- </script><script>alert(1)</script>",
      benefits: "Prepaga <!-- </SCRIPT> & \u2029",
      sectionTitles: { requirements: "Req</script>", benefits: "Ben" },
    });
    const json = serializeJsonLd(payload);
    expect(json).not.toMatch(/[<>]/);
    expect(json.toLowerCase()).not.toContain("</script");
    expect(json).not.toContain("\u2029");
    const parsed = JSON.parse(json) as { description: string };
    expect(parsed.description).toContain("<h2>Req&lt;/script&gt;</h2>");
    expect(parsed.description).toContain(
      "<li>&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;</li>",
    );
    expect(parsed.description).not.toContain("<script");
  });

  it("adds Requisitos and Beneficios under their headings, after the description", () => {
    const data = jobPostingJsonLd({
      ...located,
      description: "Texto",
      requirements: "- SQL",
      benefits: "Prepaga",
      sectionTitles: titles,
    });
    expect(data?.description).toBe(
      "<p>Texto</p><h2>Requisitos</h2><ul><li>SQL</li></ul><h2>Beneficios</h2><p>Prepaga</p>",
    );
    expect(
      jobPostingJsonLd({ ...located, description: "Texto", benefits: "  ", sectionTitles: titles })
        ?.description,
    ).toBe("<p>Texto</p>");
  });

  it("maps the employment type to Google's enum", () => {
    const types = {
      full_time: "FULL_TIME",
      part_time: "PART_TIME",
      contract: "CONTRACTOR",
      internship: "INTERN",
      temporary: "TEMPORARY",
    } as const;
    for (const [type, schema] of Object.entries(types))
      expect(
        jobPostingJsonLd({ ...located, employmentType: type as keyof typeof types })
          ?.employmentType,
      ).toBe(schema);
  });

  it("marks a fully remote posting as TELECOMMUTE with the country as requirement", () => {
    const data = jobPostingJsonLd({ ...located, workMode: "remote" });
    expect(data?.jobLocationType).toBe("TELECOMMUTE");
    expect(data?.applicantLocationRequirements).toEqual({ "@type": "Country", name: "Argentina" });
    expect(data).not.toHaveProperty("jobLocation");
    expect(jobPostingJsonLd({ ...base, workMode: "remote" })).toBeNull();
    const hybrid = jobPostingJsonLd({ ...located, workMode: "hybrid" });
    expect(hybrid).not.toHaveProperty("jobLocationType");
    expect(hybrid).toHaveProperty("jobLocation");
  });

  it("adds baseSalary only for a published salary", () => {
    expect(jobPostingJsonLd({ ...located, salary: null })).not.toHaveProperty("baseSalary");
    expect(
      jobPostingJsonLd({
        ...located,
        salary: { min: 900000, max: 1200000, currency: "ARS", period: "month" },
      })?.baseSalary,
    ).toEqual({
      "@type": "MonetaryAmount",
      currency: "ARS",
      value: {
        "@type": "QuantitativeValue",
        unitText: "MONTH",
        minValue: 900000,
        maxValue: 1200000,
      },
    });
    expect(
      jobPostingJsonLd({
        ...located,
        salary: { min: 20, max: null, currency: "USD", period: "hour" },
      })?.baseSalary,
    ).toEqual({
      "@type": "MonetaryAmount",
      currency: "USD",
      value: { "@type": "QuantitativeValue", unitText: "HOUR", minValue: 20 },
    });
    // Min equal to max is the one exact amount.
    expect(
      jobPostingJsonLd({
        ...located,
        salary: { min: 20, max: 20, currency: "USD", period: "hour" },
      })?.baseSalary,
    ).toEqual({
      "@type": "MonetaryAmount",
      currency: "USD",
      value: { "@type": "QuantitativeValue", unitText: "HOUR", value: 20 },
    });
  });
});

describe("origin", () => {
  it("accepts only the closed list", () => {
    expect(readCareersSource("linkedin")).toBe("linkedin");
    expect(readCareersSource("LinkedIn")).toBeUndefined();
    expect(readCareersSource("evil<script>")).toBeUndefined();
    expect(readCareersSource(["copy"])).toBeUndefined();
    expect(careersSearch({ source: "whatsapp", other: "x" })).toEqual({ source: "whatsapp" });
    expect(careersSearch({ source: "spam" })).toEqual({});
  });

  it("shares the canonical with its tag and never keeps another query", () => {
    const canonical = careersUrl("https://huma.test/", "/careers/andina/analista");
    expect(canonical).toBe("https://huma.test/careers/andina/analista");
    expect(shareUrl(`${canonical}?source=copy&utm=1`, "linkedin")).toBe(
      "https://huma.test/careers/andina/analista?source=linkedin",
    );
  });
});

describe("metadata", () => {
  it("has an absolute canonical without query, and none when not indexed", () => {
    const head = careersHead({
      title: "T",
      description: "D",
      url: "https://huma.test/careers/andina",
      image: "https://huma.test/og-huma.png",
    });
    expect(head.links).toEqual([{ rel: "canonical", href: "https://huma.test/careers/andina" }]);
    expect(head.meta).toContainEqual({
      property: "og:image",
      content: "https://huma.test/og-huma.png",
    });
    expect(head.meta).toContainEqual({ name: "twitter:card", content: "summary" });
    const hidden = careersHead({
      title: "T",
      description: "D",
      url: "u",
      image: "i",
      noindex: true,
    });
    expect(hidden.links).toEqual([]);
    expect(hidden.meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
  });

  it("cuts the description near 155 characters at a word", () => {
    const long = "palabra ".repeat(40);
    const excerpt = plainExcerpt(long);
    expect(excerpt.length).toBeLessThanOrEqual(155);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt).not.toMatch(/\s…$/);
    expect(plainExcerpt("Corto.\n\n- uno\n- dos")).toBe("Corto. uno, dos");
  });
});

describe("relative dates", () => {
  const now = Date.parse("2026-12-10T15:00:00.000Z");
  it("counts calendar days in the company's zone", () => {
    // 02:00 UTC on the 10th is still the 9th in Buenos Aires.
    expect(daysSincePosted("2026-12-10T02:00:00.000Z", now, "America/Argentina/Buenos_Aires")).toBe(
      1,
    );
    expect(daysSincePosted("2026-12-10T02:00:00.000Z", now, "UTC")).toBe(0);
    expect(daysSincePosted("2026-12-07T12:00:00.000Z", now, "Not/AZone")).toBe(3);
  });

  it("formats today, yesterday and days ago", () => {
    expect(relativeDays(0, "es")).toBe("hoy");
    expect(relativeDays(1, "es")).toBe("ayer");
    expect(relativeDays(3, "es")).toBe("hace 3 días");
    expect(relativeDays(3, "en")).toBe("3 days ago");
  });

  it("marks new postings for 7 days and closing ones within 7 days", () => {
    expect(isNewPosting("2026-12-04T12:00:00.000Z", now, "UTC")).toBe(true);
    expect(isNewPosting("2026-12-03T12:00:00.000Z", now, "UTC")).toBe(false);
    expect(closesSoon("2026-12-18T00:00:00.000Z", now, "UTC")).toBe(true);
    expect(closesSoon("2026-12-19T00:00:00.000Z", now, "UTC")).toBe(false);
    expect(closesSoon(null, now, "UTC")).toBe(false);
  });
});
