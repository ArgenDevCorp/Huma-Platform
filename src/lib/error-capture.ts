// Captures the original Error out-of-band so server.ts can recover the stack
// when h3 has already swallowed the throw into a generic 500 Response.
//
// The capture is scoped to the request: server.ts runs each request inside
// `runWithErrorCapture`, and errors are stored in that request's async context
// (AsyncLocalStorage, available on Workers through `nodejs_compat`). A module-level
// variable would leak one request's error (and its data) into a concurrent request
// served by the same isolate.

import { AsyncLocalStorage } from "node:async_hooks";

type CaptureStore = { error?: unknown; captured: boolean };

const storage = new AsyncLocalStorage<CaptureStore>();

/** Runs `fn` with its own capture slot; errors recorded inside stay in this request. */
export function runWithErrorCapture<T>(fn: () => T): T {
  return storage.run({ captured: false }, fn);
}

/**
 * Records an error for the current request. Outside a request context the error is
 * dropped on purpose: attributing it to whichever request asks next is the bug this
 * module exists to avoid. The first error wins (it is usually the root cause).
 */
export function captureError(error: unknown): void {
  const store = storage.getStore();
  if (!store || store.captured) return;
  store.error = error;
  store.captured = true;
}

/** Returns and clears the error captured for the current request, if any. */
export function consumeCapturedError(): unknown {
  const store = storage.getStore();
  if (!store?.captured) return undefined;
  const { error } = store;
  store.error = undefined;
  store.captured = false;
  return error;
}

if (typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("error", (event) =>
    captureError((event as ErrorEvent).error ?? event),
  );
  globalThis.addEventListener("unhandledrejection", (event) =>
    captureError((event as PromiseRejectionEvent).reason),
  );
}
