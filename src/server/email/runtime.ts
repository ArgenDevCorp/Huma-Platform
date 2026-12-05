/** Default worker dependencies from the server environment (Worker secrets / shell). */
import { logoPublicUrl } from "../admin/branding";
import { serverEnv } from "../env";
import { supabaseQueue } from "./queue";
import { selectTransport } from "./transport";
import type { WorkerDeps } from "./worker";

/** APP_URL, else the given request origin, else the local dev server. */
export function resolveAppUrl(requestOrigin?: string | null): string {
  return serverEnv.appUrl ?? requestOrigin ?? "http://localhost:8080";
}

export function defaultWorkerDeps(requestOrigin?: string | null): WorkerDeps {
  return {
    queue: supabaseQueue(),
    transport: selectTransport({
      appEnv: serverEnv.appEnv,
      apiKey: serverEnv.emailApiKey,
      fromDomain: serverEnv.emailFromDomain,
      mailpitUrl: serverEnv.mailpitUrl,
    }),
    appEnv: serverEnv.appEnv,
    allowlist: serverEnv.emailAllowlist,
    fromDomain: serverEnv.emailFromDomain,
    appUrl: resolveAppUrl(requestOrigin),
    linkSecret: () => serverEnv.linkSigningSecret,
    logoUrl: (path) => logoPublicUrl(path),
  };
}
