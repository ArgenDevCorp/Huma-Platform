import { createStart, createMiddleware } from "@tanstack/react-start";

import { csrfMiddleware } from "./csrf";
import { applyNoStore } from "./no-store";
import { renderErrorPage } from "./lib/error-page";
import { securityHeadersMiddleware } from "./security-headers";
import { uploadSizeRejection } from "./upload-guard";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Outermost after CSRF so the branded error page is covered too.
const noStoreMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next();
  applyNoStore(result instanceof Response ? result : result.response);
  return result;
});

// Runs before the server-function handler buffers a multipart body (design 3.5).
const uploadSizeGuard = createMiddleware().server(async ({ request, handlerType, next }) => {
  if (handlerType === "serverFn") {
    const rejection = uploadSizeRejection(
      request.method,
      request.headers.get("content-type"),
      request.headers.get("content-length"),
    );
    if (rejection) return rejection;
  }
  return next();
});

export const startInstance = createStart(() => ({
  requestMiddleware: [
    securityHeadersMiddleware,
    csrfMiddleware,
    uploadSizeGuard,
    noStoreMiddleware,
    errorMiddleware,
  ],
}));
