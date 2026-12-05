import { afterEach, describe, expect, it, vi } from "vitest";
import { captureError } from "./lib/error-capture";

// Each fake SSR handler captures its own error, waits so the two requests interleave,
// then returns the generic 500 that h3 produces when it swallows a throw.
vi.mock("@tanstack/react-start/server-entry", () => ({
  default: {
    async fetch(request: Request) {
      const url = new URL(request.url);
      const delay = Number(url.searchParams.get("delay"));
      await new Promise((r) => setTimeout(r, delay / 2));
      captureError(new Error(`boom-${url.pathname}`));
      await new Promise((r) => setTimeout(r, delay));
      return new Response(JSON.stringify({ unhandled: true, message: "HTTPError" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    },
  },
}));

afterEach(() => vi.restoreAllMocks());

describe("server entry error capture", () => {
  it("logs each request's own error when two concurrent requests fail", async () => {
    const logged: unknown[] = [];
    vi.spyOn(console, "error").mockImplementation((e: unknown) => {
      logged.push(e);
    });
    const { default: server } = await import("./server");

    // b captures at 15 ms, a overwrites-would-be at 20 ms, b responds at 45 ms, a at 60 ms:
    // with a shared slot, b would log a's error.
    const [ra, rb] = await Promise.all([
      server.fetch(new Request("http://x.localhost/a?delay=40"), {}, {}),
      server.fetch(new Request("http://x.localhost/b?delay=30"), {}, {}),
    ]);

    expect(ra.status).toBe(500);
    expect(rb.status).toBe(500);
    expect(ra.headers.get("content-type")).toContain("text/html");
    const messages = logged.map((e) => (e as Error).message);
    expect(messages).toEqual(["boom-/b", "boom-/a"]);
  });

  it("does not attribute an error captured outside a request to the next request", async () => {
    const logged: unknown[] = [];
    vi.spyOn(console, "error").mockImplementation((e: unknown) => {
      logged.push(e);
    });
    const { default: server } = await import("./server");
    const { consumeCapturedError } = await import("./lib/error-capture");

    captureError(new Error("stray"));
    expect(consumeCapturedError()).toBeUndefined();
    await server.fetch(new Request("http://x.localhost/c?delay=0"), {}, {});
    expect((logged[0] as Error).message).toBe("boom-/c");
  });
});
