import { describe, expect, it } from "vitest";
import { safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeRedirect("/dashboard/payroll?x=1")).toBe("/dashboard/payroll?x=1");
  });
  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "javascript:alert(1)",
    "dashboard",
    "/x\\y",
    "/\t/evil.com",
    "",
    undefined,
    42,
  ])("rejects %s", (value) => {
    expect(safeRedirect(value)).toBe("/dashboard");
  });
});
