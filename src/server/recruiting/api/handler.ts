/**
 * ATS public API v1 (`/api/v1/*`). Server routes, not server functions: machine clients
 * authenticate with a Bearer credential, not a session cookie.
 *
 * Order of checks: deployment switch (404 when off), method (405), rate limit per IP (before
 * touching credentials), credential (401), scope (403), rate limit per credential (429),
 * input (413/415/422), then one service-role RPC that re-checks the credential, the company
 * switches and the scope, and derives the company from the credential. Logs carry the request
 * id, operation and Postgres error code only: never the token, its hash or candidate data.
 */
import type { z } from "zod";
import {
  API_OPERATIONS,
  createApplicationBody,
  emptyQuery,
  encodeCursor,
  idempotencyKey,
  listApplicationsQuery,
  listJobsQuery,
  moveApplicationBody,
  rejectApplicationBody,
  uuid,
  type ApiOperation,
} from "./schemas";

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
export type AtsApiDeps = {
  /** RECRUITING_API_ENABLED for this deployment. */
  enabled: boolean;
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
  /** Fixed-window limiter; false when any rule is exceeded. Throws on infrastructure errors. */
  consume: (
    scope: string,
    subject: string,
    rules: { max: number; windowSeconds: number }[],
  ) => Promise<boolean>;
  /** Keyed hash of the client IP (never the raw address). */
  ipSubject: () => Promise<string>;
};

export const API_LIMITS = {
  /** Per client IP, before authentication (also bounds credential guessing). */
  ip: [{ max: 300, windowSeconds: 60 }],
  read: [
    { max: 120, windowSeconds: 60 },
    { max: 10_000, windowSeconds: 86_400 },
  ],
  write: [
    { max: 30, windowSeconds: 60 },
    { max: 2_000, windowSeconds: 86_400 },
  ],
} as const;

export const MAX_BODY_BYTES = 16 * 1024;
const BEARER =
  /^Bearer huma_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})$/;

type Principal = { credential_id: string; organization_id: string; scopes: string[] };
type Params = Record<string, string | undefined>;

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details?: { path: string; message: string }[],
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}

const MESSAGES: Record<string, string> = {
  not_found: "The resource does not exist or is not available to this credential.",
  method_not_allowed: "Method not allowed.",
  invalid_credential: "Missing, invalid, revoked or expired credential.",
  insufficient_scope: "The credential lacks the scope this operation requires.",
  rate_limited: "Too many requests. Retry after the indicated number of seconds.",
  unsupported_media_type: "Send the body as application/json.",
  payload_too_large: "The body exceeds 16 KiB.",
  invalid_json: "The body is not valid JSON.",
  invalid_request: "The request is not valid.",
  idempotency_key_required: "Writes need an Idempotency-Key header (8 to 128 characters).",
  idempotency_conflict: "The Idempotency-Key was already used with another request.",
  version_conflict: "The application changed. Read it again and retry with its current version.",
  job_not_open: "The job is not open for applications.",
  capacity_reached: "The job has no openings left.",
  internal_error: "Unexpected error. Retry later.",
};

function respond(
  status: number,
  body: unknown,
  requestId: string,
  extra: Record<string, string> = {},
): Response {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Request-Id": requestId,
    ...extra,
  });
  if (body === null) return new Response(null, { status, headers });
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(error: ApiError, requestId: string, allow?: string): Response {
  const extra: Record<string, string> = {};
  if (error.status === 401) extra["WWW-Authenticate"] = 'Bearer realm="huma"';
  if (error.retryAfter) extra["Retry-After"] = String(error.retryAfter);
  if (allow) extra.Allow = allow;
  return respond(
    error.status,
    {
      error: {
        code: error.code,
        message: MESSAGES[error.code] ?? MESSAGES.invalid_request,
        request_id: requestId,
        ...(error.details ? { details: error.details } : {}),
      },
    },
    requestId,
    extra,
  );
}

function invalid(issues: z.core.$ZodIssue[]): ApiError {
  return new ApiError(
    422,
    "invalid_request",
    issues.slice(0, 20).map((issue) => ({
      path: issue.path.map(String).join("."),
      // The zod message only: it never echoes the submitted value.
      message: issue.message,
    })),
  );
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Business codes raised by the RPCs (P0001) that the API exposes as 409. */
const CONFLICTS = new Set(["idempotency_conflict", "job_not_open", "capacity_reached"]);

function fromDb(error: { code?: string; message?: string }): ApiError {
  switch (error.code) {
    case "28000":
      return new ApiError(401, "invalid_credential");
    case "42501":
      return new ApiError(403, "insufficient_scope");
    case "P0002":
      return new ApiError(404, "not_found");
    case "40001":
      return new ApiError(409, "version_conflict");
    case "22023":
      return new ApiError(422, "invalid_request");
    case "P0001":
      if (error.message && CONFLICTS.has(error.message)) return new ApiError(409, error.message);
      break;
  }
  throw error;
}

async function call(deps: AtsApiDeps, fn: string, args: Record<string, unknown>) {
  const { data, error } = await deps.rpc(fn, args);
  if (error) throw fromDb(error);
  return data;
}

function queryObject(url: URL): Record<string, string> | ApiError {
  const out: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (key in out)
      return new ApiError(422, "invalid_request", [{ path: key, message: "repeated" }]);
    out[key] = value;
  }
  return out;
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw invalid(result.error.issues);
  return result.data;
}

/**
 * The body up to MAX_BODY_BYTES, read as a stream: a chunked body or a missing or false
 * Content-Length never gets buffered whole (the read stops at the first byte over the cap).
 */
async function readCapped(request: Request): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new ApiError(413, "payload_too_large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get("Content-Type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type)) throw new ApiError(415, "unsupported_media_type");
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new ApiError(413, "payload_too_large");
  const raw = await readCapped(request);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    throw new ApiError(400, "invalid_json");
  }
}

function pathId(params: Params, key: string): string {
  const value = params[key];
  // A malformed id is just a resource that does not exist.
  if (!value || !uuid.safeParse(value).success) throw new ApiError(404, "not_found");
  return value.toLowerCase();
}

type Page = { data: unknown[]; next: { created_at: string; id: string } | null };
function page(result: unknown) {
  const { data, next } = result as Page;
  return { data, next_cursor: next ? encodeCursor(next) : null };
}

type WriteResult = { status: 200 | 201; body: { id: string }; replayed: boolean };

async function authenticate(request: Request, deps: AtsApiDeps): Promise<Principal> {
  const match = BEARER.exec(request.headers.get("Authorization") ?? "");
  if (!match) throw new ApiError(401, "invalid_credential");
  const data = await call(deps, "recruiting_api_authenticate", {
    p_credential: match[1],
    p_secret_sha256: await sha256Hex(match[2]),
  });
  const row = (Array.isArray(data) ? data[0] : data) as Principal | null | undefined;
  if (!row?.credential_id) throw new ApiError(401, "invalid_credential");
  return row;
}

async function limit(
  deps: AtsApiDeps,
  scope: string,
  subject: string,
  rules: readonly { max: number; windowSeconds: number }[],
) {
  // One hit per rule, so Retry-After reflects the longest window that was exceeded (a client
  // over the daily limit is told to come back in a day, not every minute).
  let retryAfter = 0;
  for (const rule of rules) {
    if (!(await deps.consume(scope, subject, [rule])))
      retryAfter = Math.max(retryAfter, rule.windowSeconds);
  }
  if (retryAfter > 0) throw new ApiError(429, "rate_limited", undefined, retryAfter);
}

async function run(
  operation: ApiOperation,
  request: Request,
  params: Params,
  deps: AtsApiDeps,
): Promise<{ status: number; body: unknown; headers?: Record<string, string> }> {
  const spec = API_OPERATIONS[operation];
  await limit(deps, "ats-api-ip", await deps.ipSubject(), API_LIMITS.ip);
  const principal = await authenticate(request, deps);
  if (!principal.scopes.includes(spec.scope)) throw new ApiError(403, "insufficient_scope");
  await limit(
    deps,
    spec.write ? "ats-api-write" : "ats-api-read",
    principal.credential_id,
    spec.write ? API_LIMITS.write : API_LIMITS.read,
  );
  const url = new URL(request.url);
  const rawQuery = queryObject(url);
  if (rawQuery instanceof ApiError) throw rawQuery;
  const p_credential = principal.credential_id;

  if (!spec.write) {
    switch (operation) {
      case "jobs.list": {
        const q = parse(listJobsQuery, rawQuery);
        return {
          status: 200,
          body: page(
            await call(deps, "recruiting_api_list_jobs", {
              p_credential,
              p_status: q.status ?? null,
              p_limit: q.limit,
              p_after_created: q.cursor?.c ?? null,
              p_after_id: q.cursor?.i ?? null,
            }),
          ),
        };
      }
      case "jobs.get":
        parse(emptyQuery, rawQuery);
        return {
          status: 200,
          body: {
            data: await call(deps, "recruiting_api_get_job", {
              p_credential,
              p_job: pathId(params, "jobId"),
            }),
          },
        };
      case "applications.list": {
        const q = parse(listApplicationsQuery, rawQuery);
        return {
          status: 200,
          body: page(
            await call(deps, "recruiting_api_list_applications", {
              p_credential,
              p_job: q.job_id?.toLowerCase() ?? null,
              p_status: q.status ?? null,
              p_updated_since: q.updated_since ?? null,
              p_limit: q.limit,
              p_after_created: q.cursor?.c ?? null,
              p_after_id: q.cursor?.i ?? null,
            }),
          ),
        };
      }
      case "applications.get":
        parse(emptyQuery, rawQuery);
        return {
          status: 200,
          body: {
            data: await call(deps, "recruiting_api_get_application", {
              p_credential,
              p_application: pathId(params, "applicationId"),
            }),
          },
        };
      case "candidates.get":
        parse(emptyQuery, rawQuery);
        return {
          status: 200,
          body: {
            data: await call(deps, "recruiting_api_get_candidate", {
              p_credential,
              p_candidate: pathId(params, "candidateId"),
            }),
          },
        };
      case "rejection_reasons.list":
        parse(emptyQuery, rawQuery);
        return {
          status: 200,
          body: { data: await call(deps, "recruiting_api_rejection_reasons", { p_credential }) },
        };
    }
  }

  // Writes: no query string, JSON body, mandatory Idempotency-Key.
  parse(emptyQuery, rawQuery);
  const target = operation === "applications.create" ? null : pathId(params, "applicationId");
  const key = idempotencyKey.safeParse(request.headers.get("Idempotency-Key") ?? "");
  if (!key.success) throw new ApiError(422, "idempotency_key_required");
  const body = await readJson(request);
  let result: WriteResult;
  if (operation === "applications.create") {
    const input = parse(createApplicationBody, body);
    result = (await call(deps, "recruiting_api_create_application", {
      p_credential,
      p_idempotency_key: key.data,
      p_request_hash: await sha256Hex(JSON.stringify([operation, input])),
      p_job: input.job_id.toLowerCase(),
      p_first_name: input.first_name,
      p_last_name: input.last_name,
      p_email: input.email,
      p_source: input.source ?? null,
    })) as WriteResult;
  } else if (operation === "applications.move") {
    const input = parse(moveApplicationBody, body);
    result = (await call(deps, "recruiting_api_transition_application", {
      p_credential,
      p_idempotency_key: key.data,
      p_request_hash: await sha256Hex(JSON.stringify([operation, target, input])),
      p_application: target,
      p_action: "move",
      p_expected_version: input.expected_version,
      p_to_stage: input.stage_id.toLowerCase(),
    })) as WriteResult;
  } else {
    const input = parse(rejectApplicationBody, body);
    result = (await call(deps, "recruiting_api_transition_application", {
      p_credential,
      p_idempotency_key: key.data,
      p_request_hash: await sha256Hex(JSON.stringify([operation, target, input])),
      p_application: target,
      p_action: "reject",
      p_expected_version: input.expected_version,
      p_to_stage: input.stage_id?.toLowerCase() ?? null,
      p_reason_code: input.reason_code,
      p_note: input.note || null,
    })) as WriteResult;
  }
  const headers: Record<string, string> = {};
  if (result.replayed) headers["Idempotent-Replayed"] = "true";
  if (result.status === 201) headers.Location = `/api/v1/applications/${result.body.id}`;
  return { status: result.status, body: { data: result.body }, headers };
}

/**
 * Entry point of every /api/v1 route. `operations` maps the HTTP methods the route accepts;
 * any other method is a 405 with `Allow`.
 */
export async function handleAtsApi(
  request: Request,
  operations: Partial<Record<"GET" | "POST", string>>,
  params: Params,
  deps: AtsApiDeps,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (!deps.enabled) return errorResponse(new ApiError(404, "not_found"), requestId);
  const method = request.method.toUpperCase();
  const candidate = method === "GET" || method === "POST" ? operations[method] : undefined;
  const operation =
    candidate && Object.hasOwn(API_OPERATIONS, candidate) ? (candidate as ApiOperation) : null;
  if (!operation || API_OPERATIONS[operation].method !== method) {
    const allow = Object.keys(operations).join(", ");
    return errorResponse(new ApiError(405, "method_not_allowed"), requestId, allow);
  }
  try {
    const out = await run(operation, request, params, deps);
    return respond(out.status, out.body, requestId, out.headers);
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error, requestId);
    const code =
      typeof error === "object" && error && "code" in error ? String(error.code) : "unknown";
    console.error("ats.api.error", { requestId, operation, code });
    return errorResponse(new ApiError(500, "internal_error"), requestId);
  }
}

/** Production wiring: service-role client, shared limiter and keyed IP hash. */
export async function defaultAtsApiDeps(): Promise<AtsApiDeps> {
  const [{ serverEnv }, { createAdminClient }, { consumeRateLimit, hashIp }, { clientIp }] =
    await Promise.all([
      import("@/server/env"),
      import("@/server/supabase"),
      import("@/server/security/rate-limit"),
      import("@/server/request-ip"),
    ]);
  const enabled = serverEnv.recruitingApiEnabled;
  if (!enabled) {
    return {
      enabled,
      rpc: async () => ({ data: null, error: { code: "disabled" } }),
      consume: async () => false,
      ipSubject: async () => "",
    };
  }
  const db = createAdminClient();
  return {
    enabled,
    rpc: (fn, args) => db.rpc(fn as never, args as never),
    consume: (scope, subject, rules) => consumeRateLimit(db, scope, subject, rules),
    ipSubject: () => hashIp(clientIp(), serverEnv.linkSigningSecret),
  };
}

/** What the route files call: production dependencies, built per request. */
export async function serveAtsApi(
  request: Request,
  params: Params,
  operations: Partial<Record<"GET" | "POST", string>>,
): Promise<Response> {
  return handleAtsApi(request, operations, params, await defaultAtsApiDeps());
}
