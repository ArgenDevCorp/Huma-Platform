import { describe, expect, it } from "vitest";
import {
  categoryFromSlug,
  DOC_CATEGORIES,
  DOC_CATEGORY_SLUGS,
  slugFromCategory,
} from "@/lib/doc-categories";
import { submitPreboardingInput, uploadPreboardingFields } from "./schemas";

const token = "t".repeat(43);

describe("submitPreboardingInput", () => {
  it("accepts the allowlisted personal and sensitive fields", () => {
    const parsed = submitPreboardingInput.parse({
      token,
      personal: { phone: "11 5555", personalEmail: "A@B.com", hasChildren: true, childrenCount: 2 },
      sensitive: {
        documentType: "dni",
        documentNumber: "30123456",
        cuil: "20-30123456-7",
        emergencyContacts: [{ name: "Marta", relation: "mother", phone: "1" }],
      },
    });
    expect(parsed.personal.personalEmail).toBe("a@b.com");
  });

  it.each([
    ["names", { personal: { firstName: "X" } }],
    ["birth date", { personal: { birthDate: "2000-01-01" } }],
    ["bank account", { sensitive: { bankAccount: "1".repeat(22) } }],
    ["bank alias", { sensitive: { bankAlias: "mi.alias" } }],
    ["tax id", { sensitive: { taxId: "1" } }],
    ["children without hasChildren", { personal: { hasChildren: false, childrenCount: 2 } }],
    ["career without university", { personal: { hasUniversity: false, career: "X" } }],
    [
      "six emergency contacts",
      {
        sensitive: {
          emergencyContacts: Array(6).fill({ name: "a", relation: "other", phone: "1" }),
        },
      },
    ],
  ])("rejects %s", (_label, extra) => {
    expect(submitPreboardingInput.safeParse({ token, personal: {}, ...extra }).success).toBe(false);
  });

  it("defaults personal to an empty patch", () => {
    expect(submitPreboardingInput.parse({ token }).personal).toEqual({});
  });
});

describe("uploadPreboardingFields", () => {
  it("defaults the category to personal and only takes slugs", () => {
    expect(uploadPreboardingFields.parse({ token, name: "DNI" }).category).toBe("personal");
    expect(
      uploadPreboardingFields.safeParse({ token, name: "DNI", category: "Otros" }).success,
    ).toBe(false);
  });
});

describe("doc category slugs", () => {
  it("round-trips every Spanish category", () => {
    for (const name of DOC_CATEGORIES) {
      const slug = slugFromCategory(name);
      expect(slug).not.toBeNull();
      expect(categoryFromSlug(slug!)).toBe(name);
    }
    expect(DOC_CATEGORY_SLUGS).toHaveLength(DOC_CATEGORIES.length);
    expect(slugFromCategory("Mi carpeta")).toBeNull();
  });
});
