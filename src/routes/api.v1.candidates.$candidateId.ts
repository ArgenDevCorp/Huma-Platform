import { createFileRoute } from "@tanstack/react-router";

const operations = { GET: "candidates.get" };
type Ctx = { request: Request; params: Record<string, string> };
const serve = async ({ request, params }: Ctx) =>
  (await import("@/server/recruiting/api/handler")).serveAtsApi(request, params, operations);

export const Route = createFileRoute("/api/v1/candidates/$candidateId")({
  server: { handlers: { GET: serve, POST: serve, PUT: serve, PATCH: serve, DELETE: serve } },
});
