/**
 * P1.8 sitemap.xml of one company's portal: the portal and its live postings. The same 404 for
 * an unknown company, a disabled portal and a malformed slug; the same read limit as the pages
 * (careers.read). There is no global sitemap and robots.txt lists none.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/careers/$orgSlug/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { serveCareersSitemap } = await import("@/server/recruiting/careers-sitemap");
        return serveCareersSitemap(request, params.orgSlug);
      },
    },
  },
});
