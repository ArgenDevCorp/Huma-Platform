import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: vi.fn(),
  setCookie: vi.fn(),
  deleteCookie: vi.fn(),
  getRequestUrl: () => new URL("http://localhost:3000"),
}));

import { signCookieValue, verifyCookieValue } from "./cookies";

const KEY = "k".repeat(40);
const PURPOSE = "passkey-challenge:v1:";

describe("signed cookie values", () => {
  it("round-trips the data", async () => {
    const value = await signCookieValue(PURPOSE, { challengeId: "abc" }, 300, KEY);
    expect(await verifyCookieValue(PURPOSE, value, KEY)).toEqual({ challengeId: "abc" });
  });

  it("rejects a tampered payload or signature", async () => {
    const value = await signCookieValue(PURPOSE, { challengeId: "abc" }, 300, KEY);
    const [payload, sig] = value.split(".");
    const forged = btoa(JSON.stringify({ d: { challengeId: "evil" }, exp: 9e9 }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(await verifyCookieValue(PURPOSE, `${forged}.${sig}`, KEY)).toBeNull();
    expect(await verifyCookieValue(PURPOSE, `${payload}.${sig.slice(0, -2)}AA`, KEY)).toBeNull();
    expect(await verifyCookieValue(PURPOSE, `${payload}`, KEY)).toBeNull();
    expect(await verifyCookieValue(PURPOSE, `${value}.x`, KEY)).toBeNull();
  });

  it("rejects an expired value", async () => {
    const now = Date.now();
    const value = await signCookieValue(PURPOSE, { a: 1 }, 300, KEY, now);
    expect(await verifyCookieValue(PURPOSE, value, KEY, now + 299_000)).toEqual({ a: 1 });
    expect(await verifyCookieValue(PURPOSE, value, KEY, now + 301_000)).toBeNull();
  });

  it("rejects another purpose or key", async () => {
    const value = await signCookieValue(PURPOSE, { a: 1 }, 300, KEY);
    expect(await verifyCookieValue("oauth-state:v1:", value, KEY)).toBeNull();
    expect(await verifyCookieValue(PURPOSE, value, "x".repeat(40))).toBeNull();
    expect(await verifyCookieValue(PURPOSE, undefined, KEY)).toBeNull();
  });
});
