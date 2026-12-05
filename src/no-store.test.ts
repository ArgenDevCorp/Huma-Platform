import { describe, expect, it } from "vitest";
import { NO_STORE, applyNoStore } from "./no-store";

describe("applyNoStore", () => {
  it("marks dynamic responses as not storable", () => {
    const res = applyNoStore(new Response("<html>roster</html>"));
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
  });

  it("keeps a Cache-Control chosen by the handler", () => {
    const res = applyNoStore(new Response("ok", { headers: { "cache-control": "no-cache" } }));
    expect(res.headers.get("cache-control")).toBe("no-cache");
  });

  it("does not throw on immutable redirect headers", () => {
    expect(() => applyNoStore(Response.redirect("https://example.test/login", 302))).not.toThrow();
  });
});
