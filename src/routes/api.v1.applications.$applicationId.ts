import { createFileRoute } from "@tanstack/react-router";

const operations = { GET: "applications.get" };
type Ctx = { request: Request; params: Record<string, string> };
const serve = async ({ request, params }: Ctx) =>
  (await import("@/server/recruiting/api/handler")).serveAtsApi(request, params, operations);

export const Route = createFileRoute("/api/v1/applications/$applicationId")({
  server: { handlers: { GET: serve, POST: serve, PUT: serve, PATCH: serve, DELETE: serve } },
});
