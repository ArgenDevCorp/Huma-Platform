import { createStart, createMiddleware } from "@tanstack/react-start";

import { csrfMiddleware } from "./csrf";
import { applyNoStore } from "./no-store";
import { renderErrorPage } from "./lib/error-page";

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

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, noStoreMiddleware, errorMiddleware],
}));
