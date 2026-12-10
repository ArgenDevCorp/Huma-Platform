import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const consumeRateLimit = vi.fn();

vi.mock("@/server/env", () => ({
  serverEnv: { linkSigningSecret: "test-secret", appUrl: "https://huma.test" },
}));
vi.mock("@/server/request-ip", () => ({ clientIp: () => "203.0.113.7" }));
vi.mock("@/server/supabase", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/server/security/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => consumeRateLimit(...args),
  hashIp: async () => "f".repeat(64),
}));
vi.mock("@/server/admin/branding", () => ({
  logoPublicUrl: (path: string | null) => (path ? `https://cdn.test/${path}` : null),
}));

const { loadCareersPage, readPortalProfile } = await import("./careers-read");
const { serveCareersSitemap } = await import("./careers-sitemap");

const ORG = "10000000-0000-4000-8000-0000000cc001";
const profile = {
  name: "Andina",
  logoPath: null,
  coverPath: `${ORG}/cover-${ORG}.png`,
  accentColor: "#3a1747",
  welcome: "Sumate",
  about: "Somos Andina.",
  websiteUrl: "https://andina.example",
  linkedinUrl: "https://www.linkedin.com/company/andina",
  responseDays: 14,
  contactEmail: "rrhh@andina.example",
};
const row = {
  org_name: "Andina",
  job_slug: "analista",
  title: "Analista",
  description: null,
  published_at: "2026-12-01T12:00:00Z",
  closes_at: null,
  location: null,
  org_timezone: "America/Argentina/Buenos_Aires",
  org_logo_path: null,
  department: null,
  city: null,
  country: null,
  work_mode: null,
  employment_type: null,
  seniority: null,
  requirements: null,
  benefits: null,
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
};

function answer(postings: unknown[], portal: unknown) {
  rpc.mockImplementation(async (name: string) =>
    name === "recruiting_public_postings"
      ? { data: postings, error: null }
      : { data: portal, error: null },
  );
}

beforeEach(() => {
  rpc.mockReset();
  consumeRateLimit.mockReset().mockResolvedValue(true);
});

describe("portal profile", () => {
  it("turns paths into URLs and keeps checked values", () => {
    expect(readPortalProfile(profile)?.branding).toEqual({
      coverUrl: `https://cdn.test/${ORG}/cover-${ORG}.png`,
      accent: "#3a1747",
      welcome: "Sumate",
      about: "Somos Andina.",
      websiteUrl: "https://andina.example",
      linkedinUrl: "https://www.linkedin.com/company/andina",
      responseDays: 14,
      contactEmail: "rrhh@andina.example",
    });
  });

  it("drops an accent that fails AA and links that fail the checks", () => {
    const branding = readPortalProfile({
      ...profile,
      accentColor: "#e8fd65",
      websiteUrl: "javascript:alert(1)",
      linkedinUrl: "https://evil.example/linkedin.com",
      coverPath: "../other/cover.png",
      contactEmail: "not an email",
    })?.branding;
    expect(branding).toMatchObject({
      accent: null,
      websiteUrl: null,
      linkedinUrl: null,
      coverUrl: null,
      contactEmail: null,
    });
  });

  it("is null for an unknown or disabled company", () => {
    expect(readPortalProfile(null)).toBeNull();
  });
});

describe("loadCareersPage", () => {
  it("counts one read and returns postings with the branding", async () => {
    answer([row], profile);
    const page = await loadCareersPage({ orgSlug: "andina" }, "https://huma.test");
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(consumeRateLimit.mock.calls[0][1]).toBe("careers.read");
    expect(page).toMatchObject({
      enabled: true,
      company: "Andina",
      jobs: [{ job_slug: "analista" }],
    });
  });

  it("answers the same for unknown and disabled companies", async () => {
    answer([], null);
    const page = await loadCareersPage({ orgSlug: "nadie" }, "https://huma.test");
    expect(page).toMatchObject({ enabled: false, company: null, jobs: [] });
  });

  it("stops at the rate limit without reading", async () => {
    consumeRateLimit.mockResolvedValue(false);
    expect(await loadCareersPage({ orgSlug: "andina" }, "https://huma.test")).toBe("rate_limited");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("sitemap.xml", () => {
  const request = new Request("http://localhost:8080/careers/andina/sitemap.xml");

  it("serves the company's live postings as XML", async () => {
    answer([row], profile);
    const response = await serveCareersSitemap(request, "andina");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    const body = await response.text();
    expect(body).toContain("<loc>https://huma.test/careers/andina/analista</loc>");
  });

  it("is a valid empty sitemap for an enabled portal without postings", async () => {
    answer([], profile);
    const response = await serveCareersSitemap(request, "andina");
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain("<url>");
    // Browser-only cache: a CDN must not keep listing postings after they close.
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=900");
  });

  it("gives the very same 404 for unknown, disabled and malformed companies", async () => {
    answer([], null);
    const unknown = await serveCareersSitemap(request, "nadie");
    const malformed = await serveCareersSitemap(request, "../Andina");
    const confirm = await serveCareersSitemap(request, "confirm");
    for (const response of [unknown, malformed, confirm]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Not found\n");
      expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    }
  });

  it("answers 429 with Retry-After over the read limit", async () => {
    consumeRateLimit.mockResolvedValue(false);
    const response = await serveCareersSitemap(request, "andina");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
  });
});
