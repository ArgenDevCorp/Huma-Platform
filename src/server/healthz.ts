import { serverEnv } from "./env";

const PROBE_TIMEOUT_MS = 5_000;

export type HealthzDeps = {
  supabaseUrl: string;
  secretKey: string;
  fetch: typeof fetch;
};

/**
 * Probes the database with a real (tiny) query through the Data API: a one-row,
 * id-only read of `organizations` with the secret key. PostgREST's root path is
 * served from its schema cache, so it would stay green with the database down.
 */
export async function probeDatabase(deps: HealthzDeps): Promise<boolean> {
  try {
    const response = await deps.fetch(
      `${deps.supabaseUrl}/rest/v1/organizations?select=id&limit=1`,
      {
        headers: { apikey: deps.secretKey, authorization: `Bearer ${deps.secretKey}` },
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      },
    );
    // Drain the body so the connection is released; the content is never returned.
    await response.arrayBuffer().catch(() => undefined);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * GET/HEAD /healthz for the external uptime monitor (B10 C2). Deliberately
 * detail-free: plain "ok" (200) or "unavailable" (503), no checks, versions or
 * configuration. Detailed status stays in /api/health.
 */
export async function healthzResponse(
  request: Request,
  deps: HealthzDeps = defaultDeps(),
): Promise<Response> {
  const headers = {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "x-robots-tag": "noindex",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...headers, allow: "GET, HEAD" } });
  }
  let ok: boolean;
  try {
    ok = await probeDatabase(deps);
  } catch {
    ok = false;
  }
  if (!ok) console.error("healthz: database probe failed");
  const status = ok ? 200 : 503;
  const body = request.method === "HEAD" ? null : ok ? "ok" : "unavailable";
  return new Response(body, { status, headers });
}

function defaultDeps(): HealthzDeps {
  return {
    // serverEnv getters throw when config is missing; the probe treats that as down.
    get supabaseUrl() {
      return serverEnv.supabaseUrl;
    },
    get secretKey() {
      return serverEnv.supabaseSecretKey;
    },
    fetch: (...args) => fetch(...args),
  };
}
