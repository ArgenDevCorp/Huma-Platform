import { describe, expect, it, vi } from "vitest";
import { authRest } from "./auth-rest";

const base = { baseUrl: "http://sb.test", apiKey: "pk" };

function fakeFetch(status: number, body: unknown) {
  return vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(body === undefined ? null : JSON.stringify(body), { status }),
  );
}

describe("authRest", () => {
  it("sends the api key, the bearer and a JSON body", async () => {
    const fetchImpl = fakeFetch(200, { a: 1 });
    const result = await authRest("POST", "/passkeys/x", {
      ...base,
      bearer: "tok",
      body: { b: 2 },
      fetchImpl,
    });
    expect(result).toEqual({ ok: true, status: 200, data: { a: 1 } });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://sb.test/auth/v1/passkeys/x");
    const headers = init?.headers as Record<string, string>;
    expect(headers.apikey).toBe("pk");
    expect(headers.Authorization).toBe("Bearer tok");
    expect(init?.body).toBe(JSON.stringify({ b: 2 }));
  });

  it("omits the bearer and the GET body", async () => {
    const fetchImpl = fakeFetch(200, []);
    await authRest("GET", "/passkeys", { ...base, body: { x: 1 }, fetchImpl });
    const init = fetchImpl.mock.calls[0][1];
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(init?.body).toBeUndefined();
  });

  it("maps error codes and empty bodies", async () => {
    expect(
      await authRest("POST", "/x", {
        ...base,
        fetchImpl: fakeFetch(400, { error_code: "webauthn_challenge_expired" }),
      }),
    ).toEqual({ ok: false, status: 400, code: "webauthn_challenge_expired" });
    expect(
      await authRest("DELETE", "/x", { ...base, fetchImpl: fakeFetch(204, undefined) }),
    ).toEqual({ ok: true, status: 204, data: null });
    expect(
      await authRest("POST", "/x", {
        ...base,
        fetchImpl: vi.fn(async () => {
          throw new Error("down");
        }),
      }),
    ).toEqual({ ok: false, status: 0, code: "network_error" });
  });
});
