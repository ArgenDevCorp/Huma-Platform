import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleAtsApi, MAX_BODY_BYTES, type AtsApiDeps } from "./handler";
import { decodeCursor, encodeCursor } from "./schemas";

const CRED = "11111111-1111-4111-8111-111111111111";
const ORG = "22222222-2222-4222-8222-222222222222";
const JOB = "33333333-3333-4333-8333-333333333333";
const APP = "44444444-4444-4444-8444-444444444444";
const STAGE = "55555555-5555-4555-8555-555555555555";
const SECRET = "a".repeat(64);
const TOKEN = `huma_${CRED}.${SECRET}`;
const ALL = ["jobs:read", "applications:read", "applications:write", "candidates:read"];

type Rpc = AtsApiDeps["rpc"];
let rpc: ReturnType<typeof vi.fn<Rpc>>;
let consume: ReturnType<typeof vi.fn<AtsApiDeps["consume"]>>;
let scopes: string[];
let handlers: Record<string, (args: Record<string, unknown>) => { data: unknown; error: unknown }>;

function deps(overrides: Partial<AtsApiDeps> = {}): AtsApiDeps {
  return { enabled: true, rpc, consume, ipSubject: async () => "f".repeat(64), ...overrides };
}

function request(path: string, init: RequestInit & { token?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.token !== null) headers.set("Authorization", `Bearer ${init.token ?? TOKEN}`);
  return new Request(`https://app.test${path}`, { ...init, headers });
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return request(path, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "Content-Type": "application/json", "Idempotency-Key": "key-0000001", ...headers },
  });
}

async function json(response: Response) {
  return (await response.json()) as Record<string, unknown> & {
    error?: { code: string; request_id: string; details?: { path: string }[] };
  };
}

beforeEach(() => {
  scopes = [...ALL];
  handlers = {
    recruiting_api_authenticate: (args) => ({
      data:
        args.p_credential === CRED ? [{ credential_id: CRED, organization_id: ORG, scopes }] : [],
      error: null,
    }),
  };
  rpc = vi.fn<Rpc>(async (fn, args) => {
    const handler = handlers[fn];
    if (!handler) throw new Error(`unexpected rpc ${fn}`);
    return handler(args) as { data: unknown; error: null };
  });
  consume = vi.fn<AtsApiDeps["consume"]>(async () => true);
});

describe("ATS API v1 gatekeeping", () => {
  it("answers 404 for every route while the deployment switch is off", async () => {
    const response = await handleAtsApi(
      request("/api/v1/jobs"),
      { GET: "jobs.list" },
      {},
      deps({ enabled: false }),
    );
    expect(response.status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  });

  it("answers 405 with Allow for other methods", async () => {
    const response = await handleAtsApi(
      request("/api/v1/jobs", { method: "DELETE" }),
      { GET: "jobs.list" },
      {},
      deps(),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
  });

  it.each([
    ["no header", null],
    ["a malformed token", "huma_nope"],
    ["an upper-case secret", `huma_${CRED}.${"A".repeat(64)}`],
  ])("rejects %s with a uniform 401 without reaching the database", async (_, token) => {
    const response = await handleAtsApi(
      request("/api/v1/jobs", { token }),
      { GET: "jobs.list" },
      {},
      deps(),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain("Bearer");
    expect((await json(response)).error?.code).toBe("invalid_credential");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends only the SHA-256 of the secret to the database", async () => {
    handlers.recruiting_api_list_jobs = () => ({ data: { data: [], next: null }, error: null });
    await handleAtsApi(request("/api/v1/jobs"), { GET: "jobs.list" }, {}, deps());
    const auth = rpc.mock.calls.find(([fn]) => fn === "recruiting_api_authenticate")?.[1];
    expect(auth?.p_credential).toBe(CRED);
    expect(auth?.p_secret_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(SECRET);
  });

  it("answers 401 for an unknown, revoked or expired credential", async () => {
    handlers.recruiting_api_authenticate = () => ({ data: [], error: null });
    const response = await handleAtsApi(request("/api/v1/jobs"), { GET: "jobs.list" }, {}, deps());
    expect(response.status).toBe(401);
  });

  it("answers 403 when the credential lacks the scope", async () => {
    scopes = ["jobs:read"];
    const response = await handleAtsApi(
      request("/api/v1/applications"),
      { GET: "applications.list" },
      {},
      deps(),
    );
    expect(response.status).toBe(403);
    expect((await json(response)).error?.code).toBe("insufficient_scope");
  });

  it("limits by IP before authenticating", async () => {
    consume.mockResolvedValueOnce(false);
    const response = await handleAtsApi(request("/api/v1/jobs"), { GET: "jobs.list" }, {}, deps());
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("tells a client over the daily limit to come back in a day", async () => {
    consume.mockImplementation(
      async (scope, _subject, rules) =>
        scope !== "ats-api-read" || rules[0].windowSeconds !== 86_400,
    );
    const response = await handleAtsApi(request("/api/v1/jobs"), { GET: "jobs.list" }, {}, deps());
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("86400");
  });

  it("limits each credential separately for reads and writes", async () => {
    consume.mockImplementation(async (scope) => scope !== "ats-api-read");
    const response = await handleAtsApi(request("/api/v1/jobs"), { GET: "jobs.list" }, {}, deps());
    expect(response.status).toBe(429);
    expect(consume).toHaveBeenCalledWith("ats-api-read", CRED, expect.any(Array));
  });

  it("hides infrastructure errors behind a 500 with a request id", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    handlers.recruiting_api_list_jobs = () => ({
      data: null,
      error: { code: "XX000", message: "boom with secret detail" },
    });
    const response = await handleAtsApi(request("/api/v1/jobs"), { GET: "jobs.list" }, {}, deps());
    const body = await json(response);
    expect(response.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("boom");
    expect(body.error?.request_id).toBe(response.headers.get("X-Request-Id"));
    expect(JSON.stringify(error.mock.calls)).not.toContain("boom");
    error.mockRestore();
  });
});

describe("ATS API v1 reads", () => {
  it("lists jobs with an opaque cursor and passes it back", async () => {
    const next = { created_at: "2026-12-10T10:00:00.123456+00:00", id: JOB };
    handlers.recruiting_api_list_jobs = () => ({
      data: { data: [{ id: JOB }], next },
      error: null,
    });
    const first = await handleAtsApi(
      request("/api/v1/jobs?limit=1&status=open"),
      { GET: "jobs.list" },
      {},
      deps(),
    );
    const body = await json(first);
    expect(first.status).toBe(200);
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    expect(body.next_cursor).toBe(encodeCursor(next));
    await handleAtsApi(
      request(`/api/v1/jobs?cursor=${String(body.next_cursor)}`),
      { GET: "jobs.list" },
      {},
      deps(),
    );
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_api_list_jobs",
      expect.objectContaining({
        p_credential: CRED,
        p_limit: 25,
        p_after_created: next.created_at,
        p_after_id: JOB,
      }),
    );
  });

  it.each([
    ["limit=0"],
    ["limit=101"],
    ["limit=abc"],
    ["cursor=not-a-cursor"],
    ["status=deleted"],
    ["unknown=1"],
    ["limit=1&limit=2"],
  ])("rejects the query %s with 422", async (query) => {
    const response = await handleAtsApi(
      request(`/api/v1/jobs?${query}`),
      { GET: "jobs.list" },
      {},
      deps(),
    );
    expect(response.status).toBe(422);
    expect(rpc).not.toHaveBeenCalledWith("recruiting_api_list_jobs", expect.anything());
  });

  it("validates application filters", async () => {
    handlers.recruiting_api_list_applications = () => ({
      data: { data: [], next: null },
      error: null,
    });
    const ok = await handleAtsApi(
      request(
        `/api/v1/applications?job_id=${JOB}&status=active&updated_since=2026-12-01T00:00:00Z`,
      ),
      { GET: "applications.list" },
      {},
      deps(),
    );
    expect(ok.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_api_list_applications",
      expect.objectContaining({ p_job: JOB, p_status: "active" }),
    );
    const bad = await handleAtsApi(
      request("/api/v1/applications?updated_since=yesterday"),
      { GET: "applications.list" },
      {},
      deps(),
    );
    expect(bad.status).toBe(422);
  });

  it("treats a malformed id as not found", async () => {
    const response = await handleAtsApi(
      request("/api/v1/jobs/123"),
      { GET: "jobs.get" },
      { jobId: "123" },
      deps(),
    );
    expect(response.status).toBe(404);
  });

  it("maps a resource of another company to 404", async () => {
    handlers.recruiting_api_get_job = () => ({
      data: null,
      error: { code: "P0002", message: "not_found" },
    });
    const response = await handleAtsApi(
      request(`/api/v1/jobs/${JOB}`),
      { GET: "jobs.get" },
      { jobId: JOB },
      deps(),
    );
    expect(response.status).toBe(404);
    expect((await json(response)).error?.code).toBe("not_found");
  });

  it("maps a credential revoked between both checks to 401", async () => {
    handlers.recruiting_api_get_candidate = () => ({
      data: null,
      error: { code: "28000", message: "invalid_credential" },
    });
    const response = await handleAtsApi(
      request(`/api/v1/candidates/${APP}`),
      { GET: "candidates.get" },
      { candidateId: APP },
      deps(),
    );
    expect(response.status).toBe(401);
  });
});

describe("ATS API v1 writes", () => {
  beforeEach(() => {
    handlers.recruiting_api_create_application = () => ({
      data: { status: 201, body: { id: APP, version: 1 }, replayed: false },
      error: null,
    });
    handlers.recruiting_api_transition_application = () => ({
      data: { status: 200, body: { id: APP, version: 2 }, replayed: true },
      error: null,
    });
  });

  const valid = {
    job_id: JOB,
    first_name: " Ada ",
    last_name: "Synthetic",
    email: "ADA@example.invalid",
    source: "LinkedIn",
  };

  it("creates an application with 201, Location and a request fingerprint", async () => {
    const response = await handleAtsApi(
      post("/api/v1/applications", valid),
      { GET: "applications.list", POST: "applications.create" },
      {},
      deps(),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("Location")).toBe(`/api/v1/applications/${APP}`);
    expect(await json(response)).toEqual({ data: { id: APP, version: 1 } });
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_api_create_application",
      expect.objectContaining({
        p_idempotency_key: "key-0000001",
        p_request_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
        p_first_name: "Ada",
        p_email: "ada@example.invalid",
      }),
    );
    expect(consume).toHaveBeenCalledWith("ats-api-write", CRED, expect.any(Array));
  });

  it("gives the same fingerprint to the same normalized body", async () => {
    const ops = { POST: "applications.create" } as const;
    await handleAtsApi(post("/api/v1/applications", valid), ops, {}, deps());
    await handleAtsApi(
      post("/api/v1/applications", { ...valid, first_name: "Ada", email: "ada@example.invalid" }),
      ops,
      {},
      deps(),
    );
    const hashes = rpc.mock.calls
      .filter(([fn]) => fn === "recruiting_api_create_application")
      .map(([, args]) => args.p_request_hash);
    expect(hashes[0]).toBe(hashes[1]);
  });

  it("requires an Idempotency-Key", async () => {
    const response = await handleAtsApi(
      post("/api/v1/applications", valid, { "Idempotency-Key": "short" }),
      { POST: "applications.create" },
      {},
      deps(),
    );
    expect(response.status).toBe(422);
    expect((await json(response)).error?.code).toBe("idempotency_key_required");
  });

  it("requires JSON", async () => {
    const response = await handleAtsApi(
      post("/api/v1/applications", "a=b", { "Content-Type": "application/x-www-form-urlencoded" }),
      { POST: "applications.create" },
      {},
      deps(),
    );
    expect(response.status).toBe(415);
  });

  it("refuses bodies over 16 KiB", async () => {
    const response = await handleAtsApi(
      post("/api/v1/applications", { ...valid, source: "x".repeat(MAX_BODY_BYTES) }),
      { POST: "applications.create" },
      {},
      deps(),
    );
    expect(response.status).toBe(413);
  });

  it("stops reading a streamed body without Content-Length at 16 KiB", async () => {
    let pulled = 0;
    const chunk = new TextEncoder().encode("x".repeat(4096));
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        // Endless: only the cap ends the read.
        controller.enqueue(chunk);
      },
    });
    const response = await handleAtsApi(
      new Request("https://app.test/api/v1/applications", {
        method: "POST",
        body,
        // @ts-expect-error Node needs duplex for a stream body (not in the DOM types).
        duplex: "half",
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          "Content-Type": "application/json",
          "Idempotency-Key": "key-0000001",
        },
      }),
      { POST: "applications.create" },
      {},
      deps(),
    );
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(10);
    expect(rpc).not.toHaveBeenCalledWith("recruiting_api_create_application", expect.anything());
  });

  it("answers 400 to broken JSON", async () => {
    const response = await handleAtsApi(
      post("/api/v1/applications", "{"),
      { POST: "applications.create" },
      {},
      deps(),
    );
    expect(response.status).toBe(400);
  });

  it("rejects unknown fields and invalid values with paths but without values", async () => {
    const response = await handleAtsApi(
      post("/api/v1/applications", { ...valid, email: "secret-not-an-email", phone: "1" }),
      { POST: "applications.create" },
      {},
      deps(),
    );
    const body = await json(response);
    expect(response.status).toBe(422);
    expect(body.error?.details?.map((d) => d.path)).toEqual(expect.arrayContaining(["email"]));
    expect(JSON.stringify(body)).not.toContain("secret-not-an-email");
  });

  it("marks replays and maps the RPC conflicts", async () => {
    const replay = await handleAtsApi(
      post(`/api/v1/applications/${APP}/move`, { expected_version: 1, stage_id: STAGE }),
      { POST: "applications.move" },
      { applicationId: APP },
      deps(),
    );
    expect(replay.status).toBe(200);
    expect(replay.headers.get("Idempotent-Replayed")).toBe("true");

    for (const [error, status, code] of [
      [{ code: "40001", message: "conflict" }, 409, "version_conflict"],
      [{ code: "P0001", message: "idempotency_conflict" }, 409, "idempotency_conflict"],
      [{ code: "P0001", message: "job_not_open" }, 409, "job_not_open"],
      [{ code: "22023", message: "invalid" }, 422, "invalid_request"],
      [{ code: "42501", message: "insufficient_scope" }, 403, "insufficient_scope"],
    ] as const) {
      handlers.recruiting_api_transition_application = () => ({ data: null, error });
      const response = await handleAtsApi(
        post(`/api/v1/applications/${APP}/reject`, {
          expected_version: 2,
          reason_code: "profile_mismatch",
          note: "  ",
        }),
        { POST: "applications.reject" },
        { applicationId: APP },
        deps(),
      );
      expect(response.status).toBe(status);
      expect((await json(response)).error?.code).toBe(code);
    }
    expect(rpc).toHaveBeenLastCalledWith(
      "recruiting_api_transition_application",
      expect.objectContaining({ p_action: "reject", p_note: null, p_to_stage: null }),
    );
  });

  it("refuses a move without a target stage", async () => {
    const response = await handleAtsApi(
      post(`/api/v1/applications/${APP}/move`, { expected_version: 1 }),
      { POST: "applications.move" },
      { applicationId: APP },
      deps(),
    );
    expect(response.status).toBe(422);
  });
});

describe("cursor", () => {
  it("round-trips and refuses tampering", () => {
    const value = encodeCursor({ created_at: "2026-12-10T10:00:00.5+00:00", id: JOB });
    expect(decodeCursor(value)).toEqual({ c: "2026-12-10T10:00:00.5+00:00", i: JOB });
    expect(decodeCursor(`${value}!`)).toBeNull();
    expect(decodeCursor(btoa(JSON.stringify({ c: "x", i: JOB })))).toBeNull();
  });
});
