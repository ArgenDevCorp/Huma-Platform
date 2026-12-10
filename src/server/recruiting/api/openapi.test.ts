import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { API_OPERATIONS, type ApiOperation } from "./schemas";

const ROOT = join(__dirname, "..", "..", "..", "..");
const spec = readFileSync(join(ROOT, "docs", "api", "ats-v1.openapi.yaml"), "utf8");

describe("ATS API v1 OpenAPI document", () => {
  it("documents every /api/v1 route file and nothing else", () => {
    const routes = readdirSync(join(ROOT, "src", "routes"))
      .filter((name) => name.startsWith("api.v1."))
      .map((name) =>
        `/${name.replace(/\.ts$/, "")}`.replace(/\./g, "/").replace(/\$(\w+)/g, "{$1}"),
      )
      .sort();
    const documented = [...spec.matchAll(/^ {2}(\/api\/v1\/\S+):$/gm)].map((m) => m[1]).sort();
    expect(documented).toEqual(routes);
  });

  it("lists every error code the handler can return", async () => {
    const handler = readFileSync(join(__dirname, "handler.ts"), "utf8");
    const codes = new Set(
      [...handler.matchAll(/new ApiError\(\d{3}, "([a-z_]+)"/g)].map((m) => m[1]),
    );
    for (const code of ["idempotency_conflict", "job_not_open", "capacity_reached"])
      codes.add(code);
    for (const code of codes) expect(spec).toContain(`- ${code}`);
  });

  // What the handler can answer per operation (besides 200/201): every route authenticates,
  // checks the scope, rate-limits and validates the query (strict, so 422 even without
  // parameters); id routes add 404; writes read a JSON body and can conflict.
  const OPERATION_IDS: Record<ApiOperation, string> = {
    "jobs.list": "listJobs",
    "jobs.get": "getJob",
    "applications.list": "listApplications",
    "applications.get": "getApplication",
    "applications.create": "createApplication",
    "applications.move": "moveApplication",
    "applications.reject": "rejectApplication",
    "candidates.get": "getCandidate",
    "rejection_reasons.list": "listRejectionReasons",
  };
  const BY_ID = new Set<ApiOperation>(["jobs.get", "applications.get", "candidates.get"]);

  function documentedStatuses(operationId: string): string[] {
    const start = spec.indexOf(`operationId: ${operationId}\n`);
    expect(start, operationId).toBeGreaterThan(-1);
    // The block ends at the next operation (or at components).
    const rest = spec.slice(start + 1);
    const end = rest.search(/\n {4}(get|post):\n|\n {2}\/api\/|\ncomponents:/);
    const block = rest.slice(0, end === -1 ? undefined : end);
    const responses = block.slice(block.indexOf("responses:"));
    return [...responses.matchAll(/^ {8}("(\d{3})"|default):/gm)].map((m) => m[2] ?? "default");
  }

  it("documents, per operation, every status the handler can return", () => {
    for (const [operation, operationId] of Object.entries(OPERATION_IDS) as [
      ApiOperation,
      string,
    ][]) {
      const write = API_OPERATIONS[operation].write;
      const expected = ["401", "403", "422", "429", "default"];
      if (write) expected.push("400", "404", "409", "413", "415");
      else if (BY_ID.has(operation)) expected.push("404");
      expected.push(operation === "applications.create" ? "201" : "200");
      if (operation === "applications.create") expected.push("200");
      expect(documentedStatuses(operationId).sort(), operationId).toEqual(expected.sort());
    }
  });
});
