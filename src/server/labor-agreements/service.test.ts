import { describe, expect, it, vi } from "vitest";
import { agreementPatchSchema } from "@/lib/labor-agreements/schemas";
import { AGREEMENT_TEMPLATES } from "@/lib/labor-agreements/templates";

vi.mock("../auth/clients", () => ({ createUserClient: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));

const { templatePayload, uniqueName, listAgreementTemplates } = await import("./service");

describe("templatePayload", () => {
  it("every template produces a payload the RPC schema accepts", () => {
    for (const t of AGREEMENT_TEMPLATES) {
      const p = templatePayload(t.key, t.name);
      expect(agreementPatchSchema.safeParse(p).success).toBe(true);
      expect(p.templateKey).toBe(t.key);
      expect(p.notes!.length).toBeLessThanOrEqual(1000);
    }
  });

  it("Bancarios keeps business days in the 15-year tier and forces non-working days off", () => {
    const p = templatePayload("ar_cct_18_75", "Bancarios");
    expect(p.tiers.find((x) => x.minYears === 15)).toEqual({
      minYears: 15,
      days: 25,
      unit: "business",
    });
    expect(p.nonWorkingDaysOff).toBe(true);
  });

  it("rejects an unknown template", () => {
    expect(() => templatePayload("nope", "x")).toThrow();
  });
});

describe("uniqueName", () => {
  it("adds a suffix when the name is taken (case-insensitive)", () => {
    expect(uniqueName("Bancarios", [])).toBe("Bancarios");
    expect(uniqueName("Bancarios", ["bancarios"])).toBe("Bancarios (2)");
    expect(uniqueName("Bancarios", ["Bancarios", "Bancarios (2)"])).toBe("Bancarios (3)");
  });
});

describe("listAgreementTemplates", () => {
  it("lists every template with its review mark", () => {
    const { templates } = listAgreementTemplates();
    expect(templates.map((t) => t.key)).toEqual(AGREEMENT_TEMPLATES.map((t) => t.key));
    expect(templates.find((t) => t.key === "ar_lct")?.needsReview).toBe(false);
  });
});
