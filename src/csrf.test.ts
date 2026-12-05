import { isCsrfRequestAllowed } from "@tanstack/start-client-core";
import { describe, expect, it } from "vitest";
import { csrfOptions } from "./csrf";

const URL_ = "https://app.huma.test/_serverFn/abc";
const check = (headers: Record<string, string>) =>
  isCsrfRequestAllowed(csrfOptions, {
    request: new Request(URL_, { method: "POST", headers }),
    handlerType: "serverFn",
  } as never);

describe("csrf guard for server functions", () => {
  it("accepts same-origin requests", async () => {
    expect(await check({ "Sec-Fetch-Site": "same-origin" })).toBe(true);
    expect(await check({ Origin: "https://app.huma.test" })).toBe(true);
  });
  it("rejects cross-site and same-site requests", async () => {
    expect(await check({ "Sec-Fetch-Site": "cross-site" })).toBe(false);
    expect(await check({ "Sec-Fetch-Site": "same-site" })).toBe(false);
    expect(await check({ Origin: "https://evil.test" })).toBe(false);
    expect(await check({ Referer: "https://app.huma.test.evil.test/x" })).toBe(false);
  });
  it("rejects requests with no provenance headers", async () => {
    expect(await check({})).toBe(false);
  });
});
