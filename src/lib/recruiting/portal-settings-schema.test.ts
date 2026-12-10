import { describe, expect, it } from "vitest";
import { portalSettingsInput } from "./portal-settings-schema";

const base = {
  orgId: "7b0b6f0e-1c1a-4d8e-9a55-3f0b4b8e2a10",
  accentColor: null as string | null,
  welcome: "",
  about: "",
  websiteUrl: "",
  linkedinUrl: "",
  responseDays: null as number | null,
};

describe("portal settings input (server-side checks)", () => {
  it("takes no accent, an empty one, and an AA accent (normalized)", () => {
    expect(portalSettingsInput.parse(base).accentColor).toBeNull();
    expect(portalSettingsInput.parse({ ...base, accentColor: "  " }).accentColor).toBeNull();
    expect(portalSettingsInput.parse({ ...base, accentColor: "#3A1747" }).accentColor).toBe(
      "#3a1747",
    );
  });

  it("refuses an accent that fails WCAG AA", () => {
    expect(portalSettingsInput.safeParse({ ...base, accentColor: "#e8fd65" }).success).toBe(false);
    // Passes at rest, fails on hover.
    expect(portalSettingsInput.safeParse({ ...base, accentColor: "#0b6bcb" }).success).toBe(false);
  });

  it("refuses a malformed accent instead of clearing it", () => {
    for (const accentColor of ["zzz", "red", "#12345", "#3a1747; color:red"]) {
      expect(portalSettingsInput.safeParse({ ...base, accentColor }).success).toBe(false);
    }
  });

  it("checks links, response days and control characters", () => {
    expect(portalSettingsInput.safeParse({ ...base, websiteUrl: "http://x.com" }).success).toBe(
      false,
    );
    expect(portalSettingsInput.safeParse({ ...base, responseDays: 0 }).success).toBe(false);
    expect(portalSettingsInput.safeParse({ ...base, welcome: "a\u0007b" }).success).toBe(false);
    expect(portalSettingsInput.parse({ ...base, about: "a\r\nb" }).about).toBe("a\nb");
  });
});
