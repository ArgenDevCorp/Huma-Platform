import { describe, expect, it } from "vitest";
import { inlineCssVars } from "./svg-export";

const vars: Record<string, string> = {
  "--foreground": "#3a1747",
  "--border": "oklch(0.9 0.01 300)",
  "--alias": "var(--foreground)",
};
const resolve = (name: string) => vars[name] ?? "";

describe("inlineCssVars", () => {
  it("replaces variables with their resolved value", () => {
    expect(inlineCssVars('<text fill="var(--foreground)">1</text>', resolve)).toBe(
      '<text fill="#3a1747">1</text>',
    );
    expect(inlineCssVars('stroke="var( --border )"', resolve)).toBe('stroke="oklch(0.9 0.01 300)"');
  });

  it("uses the fallback, nested variables included", () => {
    expect(inlineCssVars("fill: var(--missing, #fff)", resolve)).toBe("fill: #fff");
    expect(inlineCssVars("fill: var(--missing, var(--foreground))", resolve)).toBe("fill: #3a1747");
    expect(inlineCssVars("fill: var(--alias)", resolve)).toBe("fill: #3a1747");
  });

  it("leaves unknown variables without fallback untouched", () => {
    expect(inlineCssVars("fill: var(--missing)", resolve)).toBe("fill: var(--missing)");
  });
});
