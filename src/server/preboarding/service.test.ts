import { describe, expect, it } from "vitest";
import { preboardingStatusError } from "./service";

describe("preboardingStatusError", () => {
  it.each([
    ["ok", null],
    ["invalid", "link_invalid"],
    ["completed", "link_invalid"],
    ["rate_limited", "rate_limited"],
    ["consent_required", "consent_required"],
    ["quota_exceeded", "quota_exceeded"],
    ["duplicate_document", "duplicate_document"],
    ["object_mismatch", "failed"],
    [undefined, "failed"],
  ])("%s → %s", (status, code) => {
    expect(preboardingStatusError(status)).toBe(code);
  });

  it("a refused payload on a live link is invalid, not a dead link", () => {
    expect(preboardingStatusError("invalid", true)).toBe("invalid");
    expect(preboardingStatusError("completed", true)).toBe("link_invalid");
  });
});
