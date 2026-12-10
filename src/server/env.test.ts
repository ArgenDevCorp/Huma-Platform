import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  normalizeSupabaseUrl,
  parseAppEnv,
  parseEmailAllowlist,
  parsePayslipsEnabled,
  parseRecruitingApiEnabled,
  serverEnv,
} from "./env";

describe("normalizeSupabaseUrl", () => {
  it.each([
    ["https://abc.supabase.co", "https://abc.supabase.co"],
    ["https://abc.supabase.co/", "https://abc.supabase.co"],
    ["https://abc.supabase.co/rest/v1/", "https://abc.supabase.co"],
    ["https://abc.supabase.co/rest/v1", "https://abc.supabase.co"],
    [" https://abc.supabase.co/auth/v1 ", "https://abc.supabase.co"],
    ["http://127.0.0.1:44321", "http://127.0.0.1:44321"],
  ])("%s -> %s", (raw, expected) => {
    expect(normalizeSupabaseUrl(raw)).toBe(expected);
  });
});

describe("parseAppEnv", () => {
  it.each([
    [undefined, "local"],
    ["", "local"],
    ["staging", "staging"],
    [" Production ", "production"],
    ["prod", "local"],
    ["dev", "local"],
  ])("%s -> %s", (raw, expected) => {
    expect(parseAppEnv(raw)).toBe(expected);
  });
});

describe("parseEmailAllowlist", () => {
  it("splits, trims, lower-cases and drops empties", () => {
    expect(parseEmailAllowlist(" *@Sekai.com.ar, ana@x.io ,, ")).toEqual([
      "*@sekai.com.ar",
      "ana@x.io",
    ]);
    expect(parseEmailAllowlist(undefined)).toEqual([]);
  });
});

describe("serverEnv mail getters", () => {
  const keys = [
    "LINK_SIGNING_SECRET",
    "EMAIL_API_KEY",
    "APP_URL",
    "MAILPIT_URL",
    "TURNSTILE_SECRET_KEY",
    "TURNSTILE_SITE_KEY",
    "LEADS_NOTIFY_EMAIL",
  ] as const;
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => keys.forEach((k) => (saved[k] = process.env[k])));
  afterEach(() =>
    keys.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }),
  );

  it("requires a link secret of at least 32 characters", () => {
    delete process.env.LINK_SIGNING_SECRET;
    expect(() => serverEnv.linkSigningSecret).toThrow("LINK_SIGNING_SECRET");
    process.env.LINK_SIGNING_SECRET = "short";
    expect(() => serverEnv.linkSigningSecret).toThrow("at least 32");
    process.env.LINK_SIGNING_SECRET = "x".repeat(32);
    expect(serverEnv.linkSigningSecret).toHaveLength(32);
  });

  it("treats blank optional values as missing and strips trailing slashes", () => {
    process.env.EMAIL_API_KEY = "  ";
    expect(serverEnv.emailApiKey).toBeUndefined();
    process.env.APP_URL = "https://huma-staging.sekai.com.ar/";
    expect(serverEnv.appUrl).toBe("https://huma-staging.sekai.com.ar");
    process.env.MAILPIT_URL = "http://127.0.0.1:44624/";
    expect(serverEnv.mailpitUrl).toBe("http://127.0.0.1:44624");
  });

  it("reads the contact form variables (T7)", () => {
    process.env.TURNSTILE_SECRET_KEY = " ";
    expect(serverEnv.turnstileSecretKey).toBeUndefined();
    process.env.TURNSTILE_SITE_KEY = "0x4AAA";
    expect(serverEnv.turnstileSiteKey).toBe("0x4AAA");
    process.env.LEADS_NOTIFY_EMAIL = " Ventas@Sekai.com.ar ";
    expect(serverEnv.leadsNotifyEmail).toBe("ventas@sekai.com.ar");
    delete process.env.LEADS_NOTIFY_EMAIL;
    expect(serverEnv.leadsNotifyEmail).toBeUndefined();
  });
});

describe("parsePayslipsEnabled (B15 decision 56)", () => {
  it("an explicit value wins", () => {
    expect(parsePayslipsEnabled("true", "production")).toBe(true);
    expect(parsePayslipsEnabled(" FALSE ", "local")).toBe(false);
  });
  it("a missing value is on only in the local dev server", () => {
    expect(parsePayslipsEnabled(undefined, "local")).toBe(true);
    expect(parsePayslipsEnabled(undefined, "staging")).toBe(false);
    expect(parsePayslipsEnabled("", "production")).toBe(false);
    expect(parsePayslipsEnabled("yes", "production")).toBe(false);
  });
});

describe("parseRecruitingApiEnabled (ATS API v1)", () => {
  it("an explicit value wins", () => {
    expect(parseRecruitingApiEnabled("true", "staging")).toBe(true);
    expect(parseRecruitingApiEnabled(" false ", "local")).toBe(false);
  });
  it("a missing or unknown value serves the API only in the local dev server", () => {
    expect(parseRecruitingApiEnabled(undefined, "local")).toBe(true);
    expect(parseRecruitingApiEnabled(undefined, "staging")).toBe(false);
    expect(parseRecruitingApiEnabled(undefined, "production")).toBe(false);
    expect(parseRecruitingApiEnabled("1", "production")).toBe(false);
  });
  it("every deployed Worker pins it off in wrangler.jsonc (never left to APP_ENV)", () => {
    // A Worker without APP_ENV parses as "local"; the pinned var keeps /api/v1 off there too.
    const config = readFileSync(join(__dirname, "..", "..", "wrangler.jsonc"), "utf8");
    const blocks = [...config.matchAll(/"vars":\s*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(blocks.length).toBe(2);
    for (const block of blocks) expect(block).toMatch(/"RECRUITING_API_ENABLED":\s*"false"/);
  });
});
