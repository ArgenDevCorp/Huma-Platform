import { describe, expect, it } from "vitest";
import { companyLinksInput, LINKS_MAX, toCompanyLinks } from "./links";

describe("company links (client rules match the database checks)", () => {
  it("drops non-https and malformed rows", () => {
    expect(
      toCompanyLinks([
        { label: "Intranet", url: "https://intra.example.com" },
        { label: "Viejo", url: "http://old.example.com" },
        { label: "JS", url: "javascript:alert(1)" },
        { label: 3, url: "https://x.example.com" },
        null,
      ]),
    ).toEqual([{ label: "Intranet", url: "https://intra.example.com" }]);
    expect(toCompanyLinks("nope")).toEqual([]);
  });

  it("rejects extra keys, line breaks, http and more than the max", () => {
    const ok = { label: "Beneficios", url: "https://b.example.com" };
    expect(companyLinksInput.safeParse({ links: [ok] }).success).toBe(true);
    expect(companyLinksInput.safeParse({ links: [{ ...ok, extra: 1 }] }).success).toBe(false);
    expect(companyLinksInput.safeParse({ links: [{ ...ok, label: "a\nb" }] }).success).toBe(false);
    expect(
      companyLinksInput.safeParse({ links: [{ ...ok, url: "http://b.example.com" }] }).success,
    ).toBe(false);
    expect(
      companyLinksInput.safeParse({ links: Array.from({ length: LINKS_MAX + 1 }, () => ok) })
        .success,
    ).toBe(false);
  });
});
