import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const consumeRateLimit = vi.fn();
const verifyTurnstile = vi.fn();

vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/server/env", () => ({
  serverEnv: {
    appEnv: "staging",
    linkSigningSecret: "test-secret",
    turnstileSiteKey: "site",
    turnstileSecretKey: "secret",
  },
}));
vi.mock("@/server/request-ip", () => ({ clientIp: () => "203.0.113.7" }));
vi.mock("@/server/supabase", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/server/security/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => consumeRateLimit(...args),
  hashIp: async () => "f".repeat(64),
}));
vi.mock("@/server/security/turnstile", () => ({
  resolveTurnstileConfig: () => ({ status: "enabled", siteKey: "site", secretKey: "secret" }),
  verifyTurnstile: (...args: unknown[]) => verifyTurnstile(...args),
}));
vi.mock("@/server/admin/branding", () => ({
  logoPublicUrl: (path: string | null) => (path ? `https://cdn.test/${path}` : null),
}));
vi.mock("@/server/links", () => ({
  newDerivedLink: async () => ({ tokenHash: "a".repeat(64), nonce: "nonce" }),
  hashLinkToken: async () => "b".repeat(64),
}));

const { captureApplication, confirmApplication, getDefinition, inspectApplication } =
  await import("./public-apply");

function form(overrides: Record<string, string | Blob> = {}) {
  const data = new FormData();
  const fields: Record<string, string | Blob> = {
    orgSlug: "acme",
    jobSlug: "analista",
    requestId: "10000000-0000-4000-8000-000000000001",
    firstName: "Ada",
    lastName: "Synthetic",
    email: "ada@qa.huma-test.ar",
    questionsVersion: "1",
    privacyVersion: "1",
    privacyAccepted: "true",
    turnstileToken: "token",
    answers: JSON.stringify({ years: "5" }),
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  rpc.mockReset();
  consumeRateLimit.mockReset().mockResolvedValue(true);
  verifyTurnstile.mockReset().mockResolvedValue({ ok: true });
});

describe("public apply", () => {
  it("captures a valid application with a hashed token, never the raw one", async () => {
    rpc.mockResolvedValue({ data: { status: "check_email" }, error: null });
    await expect(captureApplication(form())).resolves.toEqual({
      status: "check_email",
      retryAfterSeconds: undefined,
    });
    expect(rpc).toHaveBeenCalledWith(
      "recruiting_capture_public_application_with_mail",
      expect.objectContaining({ p_token_hash: "a".repeat(64), p_answers: { years: "5" } }),
    );
  });

  it("passes a listed origin and drops anything else without failing (P0.7)", async () => {
    rpc.mockResolvedValue({ data: { status: "check_email" }, error: null });
    await captureApplication(form({ source: "linkedin" }));
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_capture_public_application_with_mail",
      expect.objectContaining({ p_source: "linkedin" }),
    );
    await expect(captureApplication(form({ source: "<script>" }))).resolves.toMatchObject({
      status: "check_email",
    });
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_capture_public_application_with_mail",
      expect.objectContaining({ p_source: null }),
    );
  });

  it("passes contact values to the RPC and refuses malformed ones before the database (P1.6)", async () => {
    rpc.mockResolvedValue({ data: { status: "check_email" }, error: null });
    await captureApplication(form({ contact: JSON.stringify({ phone: "+54 3415550000" }) }));
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_capture_public_application_with_mail",
      expect.objectContaining({ p_contact: { phone: "+54 3415550000" } }),
    );
    await captureApplication(form());
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_capture_public_application_with_mail",
      expect.objectContaining({ p_contact: null }),
    );
    rpc.mockClear();
    for (const contact of [
      "{",
      JSON.stringify({ fax: "1" }),
      JSON.stringify({ phone: 1 }),
      "x".repeat(3000),
    ])
      await expect(captureApplication(form({ contact }))).resolves.toEqual({ status: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("shows the vacancy, company and logo URL of a live link before confirming", async () => {
    rpc.mockResolvedValue({
      data: {
        status: "ready",
        jobTitle: "Analista",
        organizationName: "Acme",
        orgSlug: "acme",
        logoPath: "org/logo.png",
      },
      error: null,
    });
    await expect(inspectApplication("raw-token")).resolves.toEqual({
      status: "ready",
      jobTitle: "Analista",
      organizationName: "Acme",
      orgSlug: "acme",
      logoUrl: "https://cdn.test/org/logo.png",
    });
  });

  it("refuses anonymous CV uploads while there is no scanner", async () => {
    const cv = new File(["%PDF-1.7"], "cv.pdf", { type: "application/pdf" });
    await expect(captureApplication(form({ cv }))).resolves.toEqual({
      status: "invalid",
      fields: { cv: "unavailable" },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed answers and fields before touching the database", async () => {
    await expect(captureApplication(form({ answers: "{" }))).resolves.toEqual({
      status: "invalid",
    });
    await expect(captureApplication(form({ email: "nope" }))).resolves.toEqual({
      status: "invalid",
    });
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("is rate limited per IP and checks the captcha", async () => {
    consumeRateLimit.mockResolvedValueOnce(false);
    await expect(captureApplication(form())).resolves.toEqual({
      status: "rate_limited",
      retryAfterSeconds: 60,
    });
    verifyTurnstile.mockResolvedValueOnce({ ok: false });
    await expect(captureApplication(form())).resolves.toEqual({ status: "captcha_error" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers a generic unavailable on database errors", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(captureApplication(form())).resolves.toEqual({ status: "unavailable" });
    await expect(confirmApplication("token")).resolves.toEqual({ status: "unavailable" });
  });

  it("adds the portal's accent, response time and contact to the Listo screen (P1.7)", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "recruiting_confirm_public_application"
        ? {
            data: {
              status: "confirmed",
              jobTitle: "Analista",
              organizationName: "Acme",
              orgSlug: "acme",
            },
            error: null,
          }
        : {
            data: {
              name: "Acme",
              logoPath: null,
              accentColor: "#e8fd65",
              responseDays: 14,
              contactEmail: "rrhh@acme.example",
            },
            error: null,
          },
    );
    const result = await confirmApplication("raw-token");
    expect(result).toMatchObject({ responseDays: 14, contactEmail: "rrhh@acme.example" });
    // A colour that fails AA never reaches the page.
    expect(result).not.toHaveProperty("accent");
    expect(rpc).toHaveBeenCalledWith("recruiting_public_portal_profile", { p_org_slug: "acme" });
  });

  it("keeps the plain Listo screen when the portal is off", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "recruiting_confirm_public_application"
        ? { data: { status: "confirmed", orgSlug: "acme" }, error: null }
        : { data: null, error: null },
    );
    await expect(confirmApplication("raw-token")).resolves.toEqual({
      status: "confirmed",
      orgSlug: "acme",
    });
  });

  it("confirms with the token hash and returns the receipt", async () => {
    rpc.mockResolvedValue({ data: { status: "confirmed", jobTitle: "Analista" }, error: null });
    await expect(confirmApplication("raw-token")).resolves.toMatchObject({ status: "confirmed" });
    expect(rpc).toHaveBeenCalledWith("recruiting_confirm_public_application", {
      p_token_hash: "b".repeat(64),
    });
  });

  it("returns no definition for a closed posting", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(getDefinition("acme", "closed")).resolves.toBeNull();
  });

  it("passes on a paused public apply without a form", async () => {
    rpc.mockResolvedValue({ data: { paused: true }, error: null });
    await expect(getDefinition("acme", "analista")).resolves.toEqual({ paused: true });
  });

  it("rate limits the form definition per IP before querying (review round 3)", async () => {
    consumeRateLimit.mockResolvedValueOnce(false);
    await expect(getDefinition("acme", "analista")).resolves.toBeNull();
    expect(consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "careers.definition",
      "f".repeat(64),
      [{ max: 120, windowSeconds: 60 }],
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it("caps verification mails per IP, company and day once the captcha passes", async () => {
    rpc.mockResolvedValue({ data: { status: "check_email" }, error: null });
    await captureApplication(form());
    expect(consumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      "careers.apply.mail",
      "f".repeat(64),
      [{ max: 20, windowSeconds: 86400 }],
    );

    consumeRateLimit.mockClear();
    verifyTurnstile.mockResolvedValueOnce({ ok: false });
    await expect(captureApplication(form())).resolves.toEqual({ status: "captcha_error" });
    expect(consumeRateLimit).not.toHaveBeenCalledWith(
      expect.anything(),
      "careers.apply.mail",
      expect.anything(),
      expect.anything(),
    );

    consumeRateLimit.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(captureApplication(form())).resolves.toEqual({
      status: "rate_limited",
      retryAfterSeconds: 3600,
    });
  });
});
