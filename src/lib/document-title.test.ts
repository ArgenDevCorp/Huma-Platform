import { describe, expect, it } from "vitest";

import { titleFromHead } from "./document-title";

describe("titleFromHead", () => {
  it("returns the title meta", () => {
    expect(titleFromHead({ meta: [{ title: "Nómina | HUMA" }, undefined] })).toBe("Nómina | HUMA");
  });
  it("returns undefined without a title", () => {
    expect(titleFromHead({ meta: [] })).toBeUndefined();
    expect(titleFromHead(undefined)).toBeUndefined();
  });
});
