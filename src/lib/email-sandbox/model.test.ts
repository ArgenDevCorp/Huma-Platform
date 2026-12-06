import { describe, expect, it } from "vitest";
import { formatAllowlist, parseAllowlist, toEmailSandbox } from "./model";

describe("parseAllowlist", () => {
  it("normalizes domains and addresses", () => {
    expect(parseAllowlist(" Staging-Mail.sekai.com.ar\n@acme.com, owner@Real.io\n\n")).toEqual([
      "*@staging-mail.sekai.com.ar",
      "*@acme.com",
      "owner@real.io",
    ]);
  });
  it("rejects garbage and dedupes", () => {
    expect(parseAllowlist("not a domain")).toBeNull();
    expect(parseAllowlist("a@b")).toBeNull();
    expect(parseAllowlist("x.com\nx.com")).toEqual(["*@x.com"]);
    expect(parseAllowlist(Array.from({ length: 21 }, (_, i) => `d${i}.com`).join("\n"))).toBeNull();
  });
  it("round-trips for display", () => {
    expect(formatAllowlist(["*@x.com", "a@y.com"])).toBe("x.com\na@y.com");
    expect(toEmailSandbox({ enabled: true, allowlist: ["*@x.com", 3] })).toEqual({
      enabled: true,
      allowlist: ["*@x.com"],
    });
    expect(toEmailSandbox(null)).toEqual({ enabled: false, allowlist: [] });
  });
});
