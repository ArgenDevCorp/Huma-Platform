import { describe, expect, it, vi } from "vitest";
import { healthzResponse, type HealthzDeps } from "./healthz";

function deps(impl: () => Promise<Response>): HealthzDeps & { fetch: ReturnType<typeof vi.fn> } {
  return { supabaseUrl: "http://127.0.0.1:44321", secretKey: "sb_secret_x", fetch: vi.fn(impl) };
}
const get = (method = "GET") => new Request("http://x.localhost/healthz", { method });

describe("healthzResponse", () => {
  it("returns 200 ok with no details when the database answers", async () => {
    const d = deps(async () => new Response('[{"id":"secret-org-id"}]', { status: 200 }));
    const res = await healthzResponse(get(), d);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(d.fetch.mock.calls[0][0]).toBe(
      "http://127.0.0.1:44321/rest/v1/organizations?select=id&limit=1",
    );
  });

  it("returns 503 without leaking the upstream error", async () => {
    const d = deps(async () => new Response("password authentication failed", { status: 500 }));
    const res = await healthzResponse(get(), d);
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("unavailable");
  });

  it("returns 503 when fetch throws or config is missing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(
      (
        await healthzResponse(
          get(),
          deps(() => Promise.reject(new Error("boom"))),
        )
      ).status,
    ).toBe(503);
    const broken = {
      get supabaseUrl(): string {
        throw new Error("Missing SUPABASE_URL");
      },
      secretKey: "",
      fetch: vi.fn(),
    } as HealthzDeps;
    expect((await healthzResponse(get(), broken)).status).toBe(503);
  });

  it("supports HEAD with empty body and rejects other methods", async () => {
    const head = await healthzResponse(
      get("HEAD"),
      deps(async () => new Response("[]")),
    );
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    const post = await healthzResponse(
      get("POST"),
      deps(async () => new Response("[]")),
    );
    expect(post.status).toBe(405);
  });
});
