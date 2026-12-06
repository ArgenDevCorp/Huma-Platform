/**
 * Minimal client for Supabase Auth's REST API (B21 T2), following `authFetch` of mfa.ts:
 * every call leaves the Worker, with the publishable key and, when given, the user's bearer.
 * Never logs bodies (they carry tokens or credentials).
 */
import { serverEnv } from "../env";

export type AuthRestMethod = "GET" | "POST" | "PATCH" | "DELETE";

export type AuthRestResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string | null };

export type AuthRestOptions = {
  bearer?: string;
  body?: unknown;
  /** Extra headers (for example the browser's User-Agent). */
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  apiKey?: string;
};

/** `path` is relative to `/auth/v1`, starting with "/". */
export async function authRest<T = unknown>(
  method: AuthRestMethod,
  path: string,
  options: AuthRestOptions = {},
): Promise<AuthRestResult<T>> {
  const base = options.baseUrl ?? serverEnv.supabaseUrl;
  const apiKey = options.apiKey ?? serverEnv.supabasePublishableKey;
  const headers: Record<string, string> = {
    apikey: apiKey,
    "Content-Type": "application/json",
    ...options.headers,
  };
  if (options.bearer) headers.Authorization = `Bearer ${options.bearer}`;
  let res: Response;
  try {
    res = await (options.fetchImpl ?? fetch)(`${base}/auth/v1${path}`, {
      method,
      headers,
      body:
        options.body === undefined || method === "GET" ? undefined : JSON.stringify(options.body),
    });
  } catch {
    return { ok: false, status: 0, code: "network_error" };
  }
  const text = await res.text().catch(() => "");
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    const body = (json ?? {}) as { error_code?: unknown; code?: unknown; error?: unknown };
    const code =
      typeof body.error_code === "string"
        ? body.error_code
        : typeof body.code === "string"
          ? body.code
          : typeof body.error === "string"
            ? body.error
            : null;
    return { ok: false, status: res.status, code };
  }
  return { ok: true, status: res.status, data: json as T };
}
