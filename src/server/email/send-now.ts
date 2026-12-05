/**
 * Immediate send after enqueueing (design §7.1). On workerd the promise is handed to
 * `waitUntil` (the cloudflare-module preset puts it on the Request) and the server function
 * returns at once; elsewhere (vite dev, tests, scripts) it is awaited with a 3 s cap. Errors
 * are swallowed: the cron retries whatever is left queued.
 */
import { getRequest } from "@tanstack/react-start/server";
import { defaultWorkerDeps } from "./runtime";
import { processRowSafe, type WorkerDeps } from "./worker";

export const SEND_NOW_TIMEOUT_MS = 3_000;

type WaitUntilRequest = Request & { waitUntil?: (promise: Promise<unknown>) => void };

function currentRequest(): WaitUntilRequest | null {
  try {
    return (getRequest() as WaitUntilRequest | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function sendNow(outboxId: string, deps: WorkerDeps): Promise<void> {
  const row = await deps.queue.claim(outboxId);
  if (row) await processRowSafe(deps, row);
}

export async function sendSoon(
  outboxId: string | null | undefined,
  makeDeps: (origin: string | null) => WorkerDeps = defaultWorkerDeps,
): Promise<void> {
  if (!outboxId) return;
  const request = currentRequest();
  let origin: string | null = null;
  try {
    origin = request ? new URL(request.url).origin : null;
  } catch {
    origin = null;
  }
  const work = Promise.resolve()
    .then(() => sendNow(outboxId, makeDeps(origin)))
    .catch(() => console.error(`email.send_soon_error outbox=${outboxId}`));
  if (typeof request?.waitUntil === "function") {
    request.waitUntil(work);
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    work,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SEND_NOW_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
}
