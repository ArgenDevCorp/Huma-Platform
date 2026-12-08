import { describe, expect, it } from "vitest";
import {
  flowIdentity,
  linkedToExistingUser,
  MSA_TENANT_ID,
  nextAcknowledged,
  pickIdentity,
  readClaims,
  unacknowledgedLink,
} from "./identity-claims";

/** The fixtures signed in at 2026-12-06T10:00:00Z; the flows start a second before. */
const STARTED = Date.parse("2026-12-06T09:59:59Z");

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
    expect(readClaims([google()], "google", "ana@acme.com", STARTED)).toEqual({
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
    expect(readClaims([google()], "google", "otro@acme.com", STARTED)).toEqual({
      ok: false,
      error: "email_mismatch",
    });
    expect(
      readClaims([google({ email_verified: false })], "google", "ana@acme.com", STARTED),
    ).toEqual({
      ok: false,
      error: "email_unverified",
    });
  });
  it("Microsoft needs tid, oid and xms_edov, and no personal accounts", () => {
    expect(
      readClaims([azure({ xms_edov: true })], "microsoft", "ana@acme.com", STARTED),
    ).toMatchObject({
      ok: true,
      claims: { subject: "oid-1", tenant: "11111111-1111-1111-1111-111111111111" },
    });
    expect(readClaims([azure({})], "microsoft", "ana@acme.com", STARTED)).toEqual({
      ok: false,
      error: "email_unverified",
    });
    expect(
      readClaims(
        [azure({ xms_edov: true, tid: MSA_TENANT_ID })],
        "microsoft",
        "ana@acme.com",
        STARTED,
      ),
    ).toEqual({ ok: false, error: "personal_account" });
    expect(readClaims([azure({ oid: undefined })], "microsoft", "ana@acme.com", STARTED)).toEqual({
      ok: false,
      error: "no_identity",
    });
  });
  it("never reads user_metadata (no identity, no claims)", () => {
    expect(readClaims([], "google", "ana@acme.com", STARTED)).toEqual({
      ok: false,
      error: "no_identity",
    });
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

  it("uses updated_at as the last use (GoTrue does not bump last_sign_in_at on a repeat login)", () => {
    const old = {
      ...google({ sub: "old" }, "2026-01-01T00:00:00Z"),
      updated_at: "2026-12-06T11:00:00Z",
    };
    const recent = google({ sub: "new" }, "2026-12-06T10:00:00Z");
    expect(pickIdentity([old, recent], "google")?.identity_data?.sub).toBe("old");
  });
});

describe("flow binding (provider swapped in the authorize URL)", () => {
  const staleAzure = {
    ...azure({ xms_edov: true, oid: "oid-ana" }),
    created_at: "2026-06-01T00:00:00Z",
    last_sign_in_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
  };
  const freshGoogle = google({}, "2026-12-06T10:00:00Z");

  it("rejects old Microsoft claims when the identity just used is Google", () => {
    expect(readClaims([staleAzure, freshGoogle], "microsoft", "ana@acme.com", STARTED)).toEqual({
      ok: false,
      error: "stale_identity",
    });
    expect(flowIdentity([staleAzure, freshGoogle], "microsoft", STARTED)).toBeNull();
  });
  it("rejects an identity of the right provider not used in this flow", () => {
    expect(readClaims([staleAzure], "microsoft", "ana@acme.com", STARTED)).toEqual({
      ok: false,
      error: "stale_identity",
    });
  });
  it("accepts the identity used in this flow, also a repeat login (only updated_at moves)", () => {
    const usedNow = { ...staleAzure, updated_at: "2026-12-06T10:00:00Z" };
    expect(
      readClaims(
        [usedNow, google({}, "2026-12-01T00:00:00Z")],
        "microsoft",
        "ana@acme.com",
        STARTED,
      ),
    ).toMatchObject({
      ok: true,
      claims: { subject: "oid-ana" },
    });
  });
  it("tolerates a small clock skew", () => {
    const skewed = google({}, new Date(STARTED - 30_000).toISOString());
    expect(readClaims([skewed], "google", "ana@acme.com", STARTED).ok).toBe(true);
  });
});

describe("unreviewed identity links (decision 21 bis without the flow)", () => {
  const linked = (id: string, createdAt: string) => ({
    provider: "google",
    identity_id: id,
    id: `sub-${id}`,
    created_at: createdAt,
  });
  const email = {
    provider: "email",
    identity_id: "e1",
    id: "u1",
    created_at: "2026-01-01T00:00:00Z",
  };
  const userCreatedAt = "2026-01-01T00:00:00Z";

  it("an identity linked later to an older user and never reviewed asks for the reset", () => {
    expect(
      unacknowledgedLink({
        identities: [email, linked("g1", "2026-12-01T00:00:00Z")],
        appMetadata: {},
        userCreatedAt,
      }),
    ).toBe(true);
  });
  it("swapped flow, then a normal Microsoft login: the Google link still resets", () => {
    const identities = [
      email,
      linked("g1", "2026-12-06T09:00:00Z"),
      { provider: "azure", identity_id: "a1", id: "x", created_at: "2026-02-01T00:00:00Z" },
    ];
    // Only the Microsoft identity was reviewed by an earlier successful callback.
    expect(
      unacknowledgedLink({
        identities,
        appMetadata: { huma_identities_acked: ["a1"] },
        userCreatedAt,
      }),
    ).toBe(true);
  });
  it("reviewed identities, the email identity and identities created with the user do not", () => {
    expect(
      unacknowledgedLink({
        identities: [email, linked("g1", "2026-12-01T00:00:00Z")],
        appMetadata: { huma_identities_acked: ["g1"] },
        userCreatedAt,
      }),
    ).toBe(false);
    expect(
      unacknowledgedLink({
        identities: [linked("g2", "2026-01-01T00:00:02Z")],
        appMetadata: {},
        userCreatedAt,
      }),
    ).toBe(false);
  });
  it("a HUMA placeholder is not an existing account", () => {
    expect(
      unacknowledgedLink({
        identities: [linked("g1", "2026-12-01T00:00:00Z")],
        appMetadata: { huma_placeholder: true },
        userCreatedAt,
      }),
    ).toBe(false);
  });
  it("the acknowledgement lists every provider identity and is null when nothing changes", () => {
    const identities = [email, linked("g1", "2026-12-01T00:00:00Z")];
    expect(nextAcknowledged(identities, {})).toEqual(["g1"]);
    expect(nextAcknowledged(identities, { huma_identities_acked: ["g1"] })).toBeNull();
  });
});
