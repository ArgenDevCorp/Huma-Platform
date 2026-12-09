import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { serverEnv } from "@/server/env";
import { createAdminClient } from "@/server/supabase";
import { consumeRateLimit } from "@/server/security/rate-limit";

const uuid = z.string().uuid();
const credential = z.object({
  credential_id: uuid,
  organization_id: uuid,
  scopes: z.array(z.string()),
});
const cursor = z.object({ at: z.string().datetime(), id: uuid });
const bearer = /^Bearer huma_([0-9a-f-]{36})\.([0-9a-f]{64})$/i;
const rate = [{ max: 120, windowSeconds: 60 }];

function json(body: unknown, status: number, requestId: string, retryAfter?: number) {
  const headers = new Headers({ "Cache-Control": "no-store", "X-Request-Id": requestId });
  if (status === 401) headers.set("WWW-Authenticate", "Bearer");
  if (retryAfter) headers.set("Retry-After", String(retryAfter));
  return Response.json(body, { status, headers });
}

async function authorize(db: SupabaseClient, authorization: string | null) {
  const match = authorization && bearer.exec(authorization);
  if (!match || !uuid.safeParse(match[1]).success || match[2] !== match[2]?.toLowerCase())
    return null;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(match[2]));
  const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
  const { data, error } = await db
    .rpc("recruiting_authenticate_api_credential", {
      p_credential: match[1],
      p_secret_sha256: hash,
      p_environment: serverEnv.appEnv === "production" ? "live" : "sandbox",
    })
    .maybeSingle();
  if (error) throw new Error("credential lookup failed");
  return data ? credential.parse(data) : null;
}

function decodeCursor(value: string) {
  if (!/^[A-Za-z0-9_-]{1,300}$/.test(value)) return null;
  try {
    return cursor.parse(JSON.parse(atob(value.replace(/-/g, "+").replace(/_/g, "/"))));
  } catch {
    return null;
  }
}

export async function handleRecruitingJobsApi(
  request: Request,
  jobId?: string,
  applications = false,
) {
  const requestId = crypto.randomUUID();
  const failure = (status: number, code: string, retryAfter?: number) =>
    json({ code, request_id: requestId }, status, requestId, retryAfter);

  try {
    const db = createAdminClient();
    const access = await authorize(db, request.headers.get("Authorization"));
    if (!access) return failure(401, "invalid_credential");
    if (!access.scopes.includes(applications ? "applications:read" : "jobs:read"))
      return failure(403, "insufficient_scope");
    if (!(await consumeRateLimit(db, "recruiting.api", access.credential_id, rate))) {
      return failure(429, "rate_limited", 60);
    }

    if (jobId !== undefined) {
      if (!uuid.safeParse(jobId).success) return failure(404, "not_found");
      const { data: job, error } = await db
        .from("recruiting_jobs")
        .select("id")
        .eq("organization_id", access.organization_id)
        .eq("id", jobId)
        .maybeSingle();
      if (error) throw new Error("job lookup failed");
      if (!job) return failure(404, "not_found");
      const { data: stages, error: stagesError } = await db
        .from("recruiting_stages")
        .select("id,name,type,position")
        .eq("organization_id", access.organization_id)
        .eq("job_id", jobId)
        .order("position")
        .order("id");
      if (stagesError) throw new Error("stage lookup failed");
      return json({ data: stages }, 200, requestId);
    }

    const params = new URL(request.url).searchParams;
    const limitText = params.get("limit") ?? "25";
    const limit = Number(limitText);
    const rawCursor = params.get("cursor");
    const after = rawCursor === null ? undefined : decodeCursor(rawCursor);
    if (!/^[1-9]\d{0,2}$/.test(limitText) || limit > 100 || after === null) {
      return failure(422, "invalid_input");
    }
    const applicationJob = applications ? params.get("job_id") : null;
    if (applicationJob && !uuid.safeParse(applicationJob).success)
      return failure(422, "invalid_input");
    let query = db
      .from(applications ? "recruiting_applications" : "recruiting_jobs")
      .select(
        applications
          ? "id,job_id,stage_id,status,version,updated_at"
          : "id,title,status,version,updated_at",
      )
      .eq("organization_id", access.organization_id)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);
    if (applicationJob) query = query.eq("job_id", applicationJob);
    if (after)
      query = query.or(
        `updated_at.lt.${after.at},and(updated_at.eq.${after.at},id.lt.${after.id})`,
      );
    const { data: rows, error } = await query.returns<{ id: string; updated_at: string }[]>();
    if (error) throw new Error("job listing failed");
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const next =
      rows.length > limit && last
        ? btoa(
            JSON.stringify(
              cursor.parse({
                at: String(last.updated_at).replace(/\+00(?::00)?$/, "Z"),
                id: last.id,
              }),
            ),
          )
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "")
        : null;
    return json({ data: page, next_cursor: next }, 200, requestId);
  } catch {
    return failure(503, "unavailable");
  }
}
