import { describe, expect, it } from "vitest";
import { PREBOARDING_CONSENT_VERSION, consentHash, consentTemplate } from "./consent";

/**
 * Editing the consent text changes its hash. When that happens on purpose, bump
 * PREBOARDING_CONSENT_VERSION and add the new pair here (keep the old ones: they identify
 * texts that people already accepted).
 */
const PINNED: Record<string, { es: string; en: string }> = {
  "2026-12-v1": {
    es: "5cde4aeb97abde35be59a57c2f9900a9e6482d5eea8334d756e9c2755c6ebd82",
    en: "1fefd6467b7cba5b3b1fa8a0e8d76dae3c4e7b197565b6557e9ff14fecc879ec",
  },
};

describe("preboarding consent", () => {
  it("has a version in the format the database accepts", () => {
    expect(PREBOARDING_CONSENT_VERSION).toMatch(/^[0-9]{4}-[0-9]{2}-v[0-9]+$/);
  });

  it("matches the pinned hashes of the current version", async () => {
    const pinned = PINNED[PREBOARDING_CONSENT_VERSION];
    expect(pinned, "pin the hashes of the new consent version").toBeDefined();
    expect(await consentHash("es")).toBe(pinned.es);
    expect(await consentHash("en")).toBe(pinned.en);
  });

  it("templates interpolate the organization name", () => {
    expect(consentTemplate("es")).toContain("{orgName}");
    expect(consentTemplate("en")).toContain("{orgName}");
  });
});
