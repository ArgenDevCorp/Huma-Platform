import { describe, expect, it } from "vitest";
import { consentText, CONSENT_SHA_PREFIX, sha256Text } from "./consent";
import { signInput, SIGNATURE_TOKEN, verifyOtpInput } from "./schemas";
import { currentStep, shaLines, shortSha, withoutTrailingPeriod } from "./status";

const SHA = "a".repeat(32) + "b".repeat(32);

describe("consentText", () => {
  it("is deterministic and names org, document and the sha prefix", () => {
    const input = { orgName: "Acme", documentName: "Política", sha256: SHA };
    const a = consentText("es", input);
    expect(a).toBe(consentText("es", input));
    expect(a).toContain("Acme");
    expect(a).toContain("«Política»");
    expect(a).toContain(SHA.slice(0, CONSENT_SHA_PREFIX));
    expect(a).not.toContain(SHA);
    expect(consentText("en", input)).not.toBe(a);
  });

  it("collapses control characters and whitespace", () => {
    const text = consentText("es", { orgName: "Ac\u0000me\n\tSA", documentName: "x", sha256: SHA });
    expect(text).toContain("Ac me SA");
    expect(text).not.toMatch(/[\r\n\t]/);
  });

  it("hashes text as sha-256 hex", async () => {
    expect(await sha256Text("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("currentStep", () => {
  const base = {
    status: "pending" as const,
    viewed: false,
    otp: { verified: false, expiresAt: null },
  };
  it("walks open → request → verify → consent", () => {
    expect(currentStep(base)).toBe("open_document");
    expect(currentStep(base, { viewed: true })).toBe("request_code");
    expect(currentStep({ ...base, viewed: true }, { codeSent: true })).toBe("verify_code");
    expect(currentStep({ ...base, viewed: true, otp: { verified: true, expiresAt: null } })).toBe(
      "consent",
    );
  });
  it("is final for non-pending states", () => {
    expect(currentStep({ ...base, status: "signed" })).toBe("final");
  });
  it("formats sha", () => {
    expect(shortSha(SHA)).toBe("aaaaaaaa…bbbbbbbb");
    expect(shaLines(SHA)).toEqual(["a".repeat(32), "b".repeat(32)]);
  });
});

describe("schemas", () => {
  it("validates tokens and codes", () => {
    expect(SIGNATURE_TOKEN.test("st1IcolmuLwOovyzKJctYqalC95FvT9qQnChPxAlXw4")).toBe(true);
    expect(SIGNATURE_TOKEN.test("short")).toBe(false);
    expect(verifyOtpInput.safeParse({ token: "x", code: "12345a" }).success).toBe(false);
  });
  it("rejects names with newlines and missing acceptance", () => {
    const ok = {
      token: "x",
      documentSha256: SHA,
      signedName: "Ana Pérez",
      consentLocale: "es",
      consentText: "x".repeat(30),
      accepted: true,
    };
    expect(signInput.safeParse(ok).success).toBe(true);
    expect(signInput.safeParse({ ...ok, signedName: "Ana\nPérez" }).success).toBe(false);
    expect(signInput.safeParse({ ...ok, accepted: false }).success).toBe(false);
  });
});

describe("withoutTrailingPeriod", () => {
  it("drops the es-AR meridiem period so a sentence does not end in '..'", () => {
    const formatted = new Intl.DateTimeFormat("es-AR", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date("2026-12-05T19:21:00Z"));
    expect(`${withoutTrailingPeriod(formatted)}.`).not.toMatch(/\.\.$/);
    expect(withoutTrailingPeriod("4:21 p. m.")).toBe("4:21 p. m");
    expect(withoutTrailingPeriod("Dec 5, 2026, 4:21 PM")).toBe("Dec 5, 2026, 4:21 PM");
  });
});

describe("consent per kind (B15)", () => {
  it("uses a different text and version for payslips", async () => {
    const { consentText, consentVersion } = await import("./consent");
    const vars = { orgName: "Acme", documentName: "Recibo", sha256: "a".repeat(64) };
    const doc = consentText("es", vars, "document");
    const payslip = consentText("es", vars, "payslip");
    expect(payslip).not.toBe(doc);
    expect(payslip).toContain("recibo de haberes");
    expect(payslip).toContain("a".repeat(16));
    expect(consentText("es", vars)).toBe(doc);
    expect(consentVersion("payslip")).toMatch(/^[0-9]{4}-[0-9]{2}-p[0-9]+$/);
    expect(consentVersion("document")).toBe("2026-12-v1");
  });
});
