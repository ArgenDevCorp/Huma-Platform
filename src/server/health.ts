import { serverEnv } from "./env";

/**
 * GET /api/health: checks that the Worker can reach Supabase (Auth and the
 * Data API). Returns only coarse status, never configuration values.
 */
export async function healthResponse(): Promise<Response> {
  const checks: Record<string, "ok" | "error"> = {};
  try {
    const headers = { apikey: serverEnv.supabasePublishableKey };
    const [auth, rest] = await Promise.all([
      fetch(`${serverEnv.supabaseUrl}/auth/v1/health`, { headers }),
      fetch(`${serverEnv.supabaseUrl}/rest/v1/`, {
        headers: { apikey: serverEnv.supabaseSecretKey },
      }),
    ]);
    checks.auth = auth.ok ? "ok" : "error";
    checks.database = rest.ok ? "ok" : "error";
  } catch (error) {
    console.error("health check failed", error);
    checks.config = "error";
  }
  const ok = Object.values(checks).every((v) => v === "ok");
  return Response.json(
    { status: ok ? "ok" : "error", checks },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
