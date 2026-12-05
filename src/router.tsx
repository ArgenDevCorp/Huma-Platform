import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { isFinalPeopleError } from "@/lib/people/types";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request on the server, one per tab in the browser.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // 401/403/404/409 cannot be fixed by retrying.
        retry: (failures, error) => failures < 1 && !isFinalPeopleError(error),
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Per-request CSP nonce from securityHeadersMiddleware; undefined in the browser.
    ssr: { nonce: (getGlobalStartContext() as { cspNonce?: string } | undefined)?.cspNonce },
  });

  // Dehydrates queries loaded during SSR into the client cache. The provider is already
  // rendered by __root.tsx, so the integration must not wrap another one.
  setupRouterSsrQueryIntegration({ router, queryClient, wrapQueryClient: false });

  return router;
};
