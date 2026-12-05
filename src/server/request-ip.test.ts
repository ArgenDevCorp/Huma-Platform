import { describe, expect, it } from "vitest";
import { pickClientIp } from "./request-ip";

describe("pickClientIp", () => {
  it("prefers cf-connecting-ip", () => {
    expect(pickClientIp("203.0.113.7", "10.0.0.1")).toBe("203.0.113.7");
    expect(pickClientIp("2001:db8::1", null)).toBe("2001:db8::1");
  });

  it("falls back to the socket address", () => {
    expect(pickClientIp(null, "127.0.0.1")).toBe("127.0.0.1");
    expect(pickClientIp("", "::1")).toBe("::1");
  });

  it("drops values Postgres would reject", () => {
    expect(pickClientIp("1.2.3.4, 5.6.7.8", null)).toBeNull();
    expect(pickClientIp("not an ip", "aa")).toBeNull();
    expect(pickClientIp(null, null)).toBeNull();
  });
});
