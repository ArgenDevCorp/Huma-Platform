import { describe, expect, it, vi } from "vitest";

vi.mock("../supabase", () => ({ createAdminClient: vi.fn() }));
vi.mock("./clients", () => ({ createUserClient: vi.fn() }));
vi.mock("./mfa", () => ({ getMfaState: vi.fn() }));
vi.mock("../request-ip", () => ({ clientIp: () => null }));

import { accessStep, parseRequirement, tokenSessionId } from "./sso-policy";
import { claimsMatchConnections } from "./oauth-deps";
import { mapSsoError } from "./sso-connections";
import { normalizeDomain, resolveEntraTenant, tenantFromIssuer } from "./entra-tenant";

const req = (over: Partial<ReturnType<typeof parseRequirement>> = {}) => ({
  ...parseRequirement({ in_force: true, satisfied: false, providers: ["google", "okta"] })!,
  ...over,
});

describe("access step", () => {
  it("SSO goes first, then MFA (decision 29)", () => {
    expect(accessStep("challenge", req())).toBe("sso");
    expect(accessStep("enroll", req())).toBe("sso");
    expect(accessStep("challenge", req({ satisfied: true }))).toBe("challenge");
    expect(accessStep("enroll", null)).toBe("enroll");
    expect(accessStep("ok", req())).toBe("sso");
    expect(accessStep("ok", req({ satisfied: true }))).toBe("ok");
    expect(accessStep("ok", req({ inForce: false }))).toBe("ok");
    expect(accessStep("ok", null)).toBe("ok");
  });
  it("keeps only known providers", () => {
    expect(req().providers).toEqual(["google"]);
  });
});

describe("tokenSessionId", () => {
  const jwt = (payload: object) => `x.${btoa(JSON.stringify(payload)).replace(/=+$/, "")}.y`;
  it("reads a uuid session_id", () => {
    const sid = "30000000-0000-0000-0000-0000000021a1";
    expect(tokenSessionId(jwt({ session_id: sid }))).toBe(sid);
  });
  it("rejects garbage", () => {
    expect(tokenSessionId(jwt({ session_id: "nope" }))).toBeNull();
    expect(tokenSessionId("bad")).toBeNull();
  });
});

describe("claimsMatchConnections", () => {
  const claims = {
    provider: "google" as const,
    subject: "s",
    tenant: "acme.com",
    email: "a@acme.com",
    emailVerified: true,
    identityCreatedAt: null,
  };
  const google = {
    provider: "google" as const,
    google_hosted_domains: ["acme.com"],
    microsoft_tenant_id: null,
  };
  const ms = {
    provider: "microsoft" as const,
    google_hosted_domains: null,
    microsoft_tenant_id: "11111111-1111-1111-1111-111111111111",
  };
  it("matches by provider and tenant", () => {
    expect(claimsMatchConnections(claims, [google])).toBe(true);
    expect(claimsMatchConnections({ ...claims, tenant: "evil.com" }, [google])).toBe(false);
    expect(claimsMatchConnections({ ...claims, tenant: null }, [google])).toBe(false);
    expect(claimsMatchConnections(claims, [ms])).toBe(false);
    expect(
      claimsMatchConnections(
        { ...claims, provider: "microsoft", tenant: "11111111-1111-1111-1111-111111111111" },
        [ms],
      ),
    ).toBe(true);
  });
});

describe("mapSsoError", () => {
  it("maps business codes and hides the rest", () => {
    expect(mapSsoError({ code: "P0001", message: "invalid_domains" })).toBe("invalid_domains");
    expect(mapSsoError({ code: "P0001", message: "other" })).toBe("failed");
    expect(mapSsoError({ code: "42501" })).toBe("forbidden");
    expect(mapSsoError(null)).toBe("failed");
  });
});

describe("entra tenant", () => {
  it("validates domains and issuers", () => {
    expect(normalizeDomain(" Contoso.COM ")).toBe("contoso.com");
    expect(normalizeDomain("contoso.com/evil")).toBeNull();
    expect(normalizeDomain("localhost")).toBeNull();
    expect(
      tenantFromIssuer(
        "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
      ),
    ).toBe("11111111-1111-1111-1111-111111111111");
    expect(
      tenantFromIssuer("https://evil.example/11111111-1111-1111-1111-111111111111/v2.0"),
    ).toBeNull();
  });
  it("resolves through the discovery document", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            issuer: "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0",
          }),
        ),
    ) as unknown as typeof fetch;
    expect(await resolveEntraTenant("contoso.com", fetcher)).toEqual({
      ok: true,
      tenantId: "11111111-1111-1111-1111-111111111111",
    });
    expect(await resolveEntraTenant("bad domain", fetcher)).toEqual({
      ok: false,
      error: "invalid",
    });
  });
});
