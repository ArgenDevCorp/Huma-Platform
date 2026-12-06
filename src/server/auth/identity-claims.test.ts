import { describe, expect, it } from "vitest";
import { linkedToExistingUser, MSA_TENANT_ID, pickIdentity, readClaims } from "./identity-claims";

const google = (over: Record<string, unknown> = {}, at = "2026-12-06T10:00:00Z") => ({
  provider: "google",
  id: "g-sub",
  created_at: "2026-12-01T00:00:00Z",
  last_sign_in_at: at,
  identity_data: {
    sub: "g-sub",
    email: "Ana@Acme.com",
    email_verified: true,
    custom_claims: { hd: "acme.com" },
    ...over,
  },
});
const azure = (custom: Record<string, unknown>) => ({
  provider: "azure",
  id: "x",
  created_at: "2026-12-01T00:00:00Z",
  last_sign_in_at: "2026-12-06T10:00:00Z",
  identity_data: {
    email: "ana@acme.com",
    custom_claims: { tid: "11111111-1111-1111-1111-111111111111", oid: "oid-1", ...custom },
  },
});

describe("identity claims", () => {
  it("picks the newest identity of the provider", () => {
    const old = google({ sub: "old" }, "2026-01-01T00:00:00Z");
    const recent = google({ sub: "new" }, "2026-12-06T00:00:00Z");
    expect(pickIdentity([old, recent, azure({})], "google")?.identity_data?.sub).toBe("new");
  });
  it("reads Google sub and hd", () => {
    expect(readClaims([google()], "google", "ana@acme.com")).toEqual({
      ok: true,
      claims: {
        provider: "google",
        subject: "g-sub",
        tenant: "acme.com",
        email: "ana@acme.com",
        emailVerified: true,
        identityCreatedAt: "2026-12-01T00:00:00Z",
      },
    });
  });
  it("rejects a different or unverified email", () => {
    expect(readClaims([google()], "google", "otro@acme.com")).toEqual({
      ok: false,
      error: "email_mismatch",
    });
    expect(readClaims([google({ email_verified: false })], "google", "ana@acme.com")).toEqual({
      ok: false,
      error: "email_unverified",
    });
  });
  it("Microsoft needs tid, oid and xms_edov, and no personal accounts", () => {
    expect(readClaims([azure({ xms_edov: true })], "microsoft", "ana@acme.com")).toMatchObject({
      ok: true,
      claims: { subject: "oid-1", tenant: "11111111-1111-1111-1111-111111111111" },
    });
    expect(readClaims([azure({})], "microsoft", "ana@acme.com")).toEqual({
      ok: false,
      error: "email_unverified",
    });
    expect(
      readClaims([azure({ xms_edov: true, tid: MSA_TENANT_ID })], "microsoft", "ana@acme.com"),
    ).toEqual({ ok: false, error: "personal_account" });
    expect(readClaims([azure({ oid: undefined })], "microsoft", "ana@acme.com")).toEqual({
      ok: false,
      error: "no_identity",
    });
  });
  it("never reads user_metadata (no identity, no claims)", () => {
    expect(readClaims([], "google", "ana@acme.com")).toEqual({ ok: false, error: "no_identity" });
  });
  it("detects an identity linked during the flow to an older user", () => {
    const startedAt = Date.parse("2026-12-06T10:00:00Z");
    expect(
      linkedToExistingUser({
        identityCreatedAt: "2026-12-06T10:00:05Z",
        userCreatedAt: "2026-01-01T00:00:00Z",
        startedAt,
      }),
    ).toBe(true);
    // Placeholder created in the same flow: the user is not older than the flow.
    expect(
      linkedToExistingUser({
        identityCreatedAt: "2026-12-06T10:00:05Z",
        userCreatedAt: "2026-12-06T10:00:01Z",
        startedAt,
      }),
    ).toBe(false);
    // Identity already linked before.
    expect(
      linkedToExistingUser({
        identityCreatedAt: "2026-11-01T00:00:00Z",
        userCreatedAt: "2026-01-01T00:00:00Z",
        startedAt,
      }),
    ).toBe(false);
  });
});
