import { describe, expect, it } from "vitest";
import { defaultNoticeValid, initialPrivacyNotice } from "./privacy-notice";

describe("initialPrivacyNotice (ATS-13)", () => {
  it("prefills a new form with the company default", () => {
    expect(initialPrivacyNotice(null, "Aviso de la empresa")).toBe("Aviso de la empresa");
    expect(initialPrivacyNotice(undefined, null)).toBe("");
  });
  it("keeps the notice of a saved form", () => {
    expect(initialPrivacyNotice({ privacyNotice: "Propio" }, "Aviso de la empresa")).toBe("Propio");
  });
});

describe("defaultNoticeValid", () => {
  it("accepts blank (clears) and up to 20000 characters", () => {
    expect(defaultNoticeValid("   ")).toBe(true);
    expect(defaultNoticeValid("x".repeat(20000))).toBe(true);
    expect(defaultNoticeValid("x".repeat(20001))).toBe(false);
  });
});
