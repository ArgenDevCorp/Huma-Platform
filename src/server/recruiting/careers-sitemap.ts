import { careersSitemapXml } from "@/lib/recruiting/careers-sitemap";
import { serverEnv } from "@/server/env";
import { careersInput, loadCareersPage } from "./careers-read";

/** The one 404 body: unknown, disabled and malformed look exactly the same. */
export function sitemapNotFound(): Response {
  return new Response("Not found\n", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

type Deps = { load: typeof loadCareersPage; appUrl: string | undefined };

export async function serveCareersSitemap(
  request: Request,
  orgSlug: string,
  deps: Deps = { load: loadCareersPage, appUrl: serverEnv.appUrl },
): Promise<Response> {
  const input = careersInput.omit({ jobSlug: true }).safeParse({ orgSlug });
  if (!input.success || input.data.orgSlug === "confirm") return sitemapNotFound();
  let page: Awaited<ReturnType<typeof loadCareersPage>>;
  try {
    page = await deps.load(input.data, deps.appUrl ?? new URL(request.url).origin);
  } catch {
    console.error("careers.sitemap.failed");
    return new Response("Unavailable\n", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  if (page === "rate_limited")
    return new Response("Too many requests\n", {
      status: 429,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": "60",
      },
    });
  if (!page.enabled) return sitemapNotFound();
  return new Response(careersSitemapXml(page.origin, input.data.orgSlug, page.jobs), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // Browser-only cache: a shared cache would keep listing a closed posting (or a portal turned
      // off) after the pages already answer 404.
      "Cache-Control": "private, max-age=900",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
